import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const migrationPath = fileURLToPath(new URL('./migrations/0001_init.sql', import.meta.url));
let sql = readFileSync(migrationPath, 'utf8');
const foreignKeys = [];
const foreignKeyPattern = /^-- AddForeignKey\r?\nALTER TABLE ("[^"]+") ADD CONSTRAINT ("[^"]+") FOREIGN KEY \(([^)]+)\) REFERENCES ("[^"]+")\(([^)]+)\) ON DELETE ([A-Z ]+) ON UPDATE ([A-Z ]+);\r?\n?/gm;

sql = sql.replace(foreignKeyPattern, (_statement, table, name, columns, referencedTable, referencedColumns, onDelete, onUpdate) => {
  foreignKeys.push({
    table,
    name,
    clause: `CONSTRAINT ${name} FOREIGN KEY (${columns}) REFERENCES ${referencedTable}(${referencedColumns}) ON DELETE ${onDelete.trim()} ON UPDATE ${onUpdate.trim()}`,
  });
  return '';
});

for (const foreignKey of foreignKeys) {
  const tablePattern = new RegExp(`(CREATE TABLE ${foreignKey.table} \\([\\s\\S]*?)(\\n\\);)`);
  let inserted = false;
  sql = sql.replace(tablePattern, (createTable, body, close) => {
    if (body.includes(`CONSTRAINT ${foreignKey.name} `)) {
      inserted = true;
      return createTable;
    }
    inserted = true;
    return `${body},\n    ${foreignKey.clause}${close}`;
  });
  if (!inserted) throw new Error(`Could not attach ${foreignKey.name} to ${foreignKey.table}`);
}

const guards = `
-- D1 integrity guards and enum checks that Prisma 5's SQLite connector cannot model.
CREATE TRIGGER "Booking_guard_insert"
BEFORE INSERT ON "Booking"
BEGIN
  SELECT RAISE(ABORT, 'booking_time_order') WHERE NEW."endTime" <= NEW."startTime";
  SELECT RAISE(ABORT, 'no_overlap_booking')
  WHERE NEW."status" IN ('PENDING', 'CONFIRMED') AND EXISTS (
    SELECT 1 FROM "Booking" AS existing
      WHERE existing."id" <> NEW."id"
        AND existing."deviceId" = NEW."deviceId"
      AND existing."status" IN ('PENDING', 'CONFIRMED')
      AND NEW."startTime" < existing."endTime"
      AND NEW."endTime" > existing."startTime"
  );
  SELECT RAISE(ABORT, 'active_booking_exists')
  WHERE NEW."userId" IS NOT NULL AND NEW."isWalkIn" = 0
    AND NEW."status" IN ('PENDING', 'CONFIRMED') AND EXISTS (
      SELECT 1 FROM "Booking" AS existing
      WHERE existing."id" <> NEW."id"
        AND existing."userId" = NEW."userId"
        AND existing."isWalkIn" = 0
        AND existing."status" IN ('PENDING', 'CONFIRMED')
        AND datetime(existing."endTime") > CURRENT_TIMESTAMP
      AND (NEW."groupId" IS NULL OR existing."groupId" IS NULL OR existing."groupId" <> NEW."groupId")
    );
END;

CREATE TRIGGER "Booking_guard_update"
BEFORE UPDATE OF "deviceId", "startTime", "endTime", "status", "userId", "groupId", "isWalkIn" ON "Booking"
BEGIN
  SELECT RAISE(ABORT, 'booking_time_order') WHERE NEW."endTime" <= NEW."startTime";
  SELECT RAISE(ABORT, 'no_overlap_booking')
  WHERE NEW."status" IN ('PENDING', 'CONFIRMED') AND EXISTS (
    SELECT 1 FROM "Booking" AS existing
    WHERE existing."id" <> NEW."id"
      AND existing."deviceId" = NEW."deviceId"
      AND existing."status" IN ('PENDING', 'CONFIRMED')
      AND NEW."startTime" < existing."endTime"
      AND NEW."endTime" > existing."startTime"
  );
  SELECT RAISE(ABORT, 'active_booking_exists')
  WHERE NEW."userId" IS NOT NULL AND NEW."isWalkIn" = 0
    AND NEW."status" IN ('PENDING', 'CONFIRMED') AND EXISTS (
      SELECT 1 FROM "Booking" AS existing
      WHERE existing."id" <> NEW."id"
        AND existing."userId" = NEW."userId"
        AND existing."isWalkIn" = 0
        AND existing."status" IN ('PENDING', 'CONFIRMED')
        AND datetime(existing."endTime") > CURRENT_TIMESTAMP
        AND (NEW."groupId" IS NULL OR existing."groupId" IS NULL OR existing."groupId" <> NEW."groupId")
    );
END;

CREATE TRIGGER "TournamentEntry_capacity_insert"
BEFORE INSERT ON "TournamentEntry"
WHEN (SELECT COUNT(*) FROM "TournamentEntry" WHERE "tournamentId" = NEW."tournamentId") >=
     (SELECT "maxPlayers" FROM "Tournament" WHERE "id" = NEW."tournamentId")
BEGIN
  SELECT RAISE(ABORT, 'tournament_full');
END;

CREATE TRIGGER "AuditLog_details_json_insert"
BEFORE INSERT ON "AuditLog"
WHEN NEW."details" IS NOT NULL AND json_valid(NEW."details") = 0
BEGIN
  SELECT RAISE(ABORT, 'invalid_audit_details_json');
END;

CREATE TRIGGER "AuditLog_details_json_update"
BEFORE UPDATE OF "details" ON "AuditLog"
WHEN NEW."details" IS NOT NULL AND json_valid(NEW."details") = 0
BEGIN
  SELECT RAISE(ABORT, 'invalid_audit_details_json');
END;

CREATE TRIGGER "LoginRequest_status_insert"
BEFORE INSERT ON "LoginRequest"
WHEN NEW."status" NOT IN ('PENDING', 'AWAITING_CONTACT', 'CONFIRMED', 'CONSUMED', 'FAILED')
BEGIN
  SELECT RAISE(ABORT, 'invalid_LoginRequest_status');
END;

CREATE TRIGGER "LoginRequest_status_update"
BEFORE UPDATE OF "status" ON "LoginRequest"
WHEN NEW."status" NOT IN ('PENDING', 'AWAITING_CONTACT', 'CONFIRMED', 'CONSUMED', 'FAILED')
BEGIN
  SELECT RAISE(ABORT, 'invalid_LoginRequest_status');
END;

CREATE TRIGGER "Device_enum_insert"
BEFORE INSERT ON "Device"
WHEN NEW."type" NOT IN ('PC', 'PS5', 'PS4', 'XBOX') OR NEW."powerStatus" NOT IN ('ONLINE', 'OFFLINE', 'UNKNOWN')
BEGIN
  SELECT RAISE(ABORT, 'invalid_Device_enum');
END;

CREATE TRIGGER "Device_enum_update"
BEFORE UPDATE OF "type", "powerStatus" ON "Device"
WHEN NEW."type" NOT IN ('PC', 'PS5', 'PS4', 'XBOX') OR NEW."powerStatus" NOT IN ('ONLINE', 'OFFLINE', 'UNKNOWN')
BEGIN
  SELECT RAISE(ABORT, 'invalid_Device_enum');
END;

CREATE TRIGGER "StationGroup_type_insert"
BEFORE INSERT ON "StationGroup"
WHEN NEW."type" NOT IN ('PC', 'PS5', 'PS4', 'XBOX')
BEGIN
  SELECT RAISE(ABORT, 'invalid_StationGroup_type');
END;

CREATE TRIGGER "StationGroup_type_update"
BEFORE UPDATE OF "type" ON "StationGroup"
WHEN NEW."type" NOT IN ('PC', 'PS5', 'PS4', 'XBOX')
BEGIN
  SELECT RAISE(ABORT, 'invalid_StationGroup_type');
END;

CREATE TRIGGER "Booking_status_insert"
BEFORE INSERT ON "Booking"
WHEN NEW."status" NOT IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW')
BEGIN
  SELECT RAISE(ABORT, 'invalid_Booking_status');
END;

CREATE TRIGGER "Booking_status_update"
BEFORE UPDATE OF "status" ON "Booking"
WHEN NEW."status" NOT IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW')
BEGIN
  SELECT RAISE(ABORT, 'invalid_Booking_status');
END;

CREATE TRIGGER "AuditLog_actorType_insert"
BEFORE INSERT ON "AuditLog"
WHEN NEW."actorType" NOT IN ('ADMIN', 'OWNER', 'STAFF', 'PLAYER', 'SYSTEM', 'AGENT')
BEGIN
  SELECT RAISE(ABORT, 'invalid_AuditLog_actorType');
END;

CREATE TRIGGER "AuditLog_actorType_update"
BEFORE UPDATE OF "actorType" ON "AuditLog"
WHEN NEW."actorType" NOT IN ('ADMIN', 'OWNER', 'STAFF', 'PLAYER', 'SYSTEM', 'AGENT')
BEGIN
  SELECT RAISE(ABORT, 'invalid_AuditLog_actorType');
END;

CREATE TRIGGER "ArenaMember_role_insert"
BEFORE INSERT ON "ArenaMember"
WHEN NEW."role" NOT IN ('OWNER', 'STAFF')
BEGIN
  SELECT RAISE(ABORT, 'invalid_ArenaMember_role');
END;

CREATE TRIGGER "ArenaMember_role_update"
BEFORE UPDATE OF "role" ON "ArenaMember"
WHEN NEW."role" NOT IN ('OWNER', 'STAFF')
BEGIN
  SELECT RAISE(ABORT, 'invalid_ArenaMember_role');
END;

CREATE TRIGGER "ArenaOffer_stationType_insert"
BEFORE INSERT ON "ArenaOffer"
WHEN NEW."stationType" NOT IN ('', 'PC', 'PS5', 'PS4', 'XBOX')
BEGIN
  SELECT RAISE(ABORT, 'invalid_ArenaOffer_stationType');
END;

CREATE TRIGGER "ArenaOffer_stationType_update"
BEFORE UPDATE OF "stationType" ON "ArenaOffer"
WHEN NEW."stationType" NOT IN ('', 'PC', 'PS5', 'PS4', 'XBOX')
BEGIN
  SELECT RAISE(ABORT, 'invalid_ArenaOffer_stationType');
END;
`;

if (!sql.includes('CREATE TRIGGER "Booking_guard_insert"')) {
  sql = `${sql.trimEnd()}\n${guards}`;
}

writeFileSync(migrationPath, sql);
process.stdout.write(`Normalized migration with ${foreignKeys.length} foreign-key statements and D1 integrity guards.\n`);
