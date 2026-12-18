import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const migrationPath = fileURLToPath(new URL('./migrations/0001_init.sql', import.meta.url));
const sql = readFileSync(migrationPath, 'utf8');
const db = new DatabaseSync(':memory:');

try {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(sql);

  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all();
  if (tables.length !== 29) {
    throw new Error(`Expected 29 tables, found ${tables.length}`);
  }

  const foreignKeyViolations = db.prepare('PRAGMA foreign_key_check').all();
  if (foreignKeyViolations.length > 0) {
    throw new Error(`Foreign key check found ${foreignKeyViolations.length} violation(s)`);
  }

  db.prepare(`
    INSERT INTO "Cafe" (
      "id", "slug", "nameEn", "nameAr", "areaEn", "areaAr", "addressEn", "addressAr",
      "taglineEn", "taglineAr", "hoursEn", "hoursAr", "hourlyRate", "nightShiftRate",
      "coverImage", "updatedAt"
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('cafe-1', 'cafe-1', 'Cafe', 'مقهى', 'Area', 'منطقة', 'Address', 'عنوان', 'Tagline', 'وصف', 'Hours', 'ساعات', 10, 5, '', '2026-01-01T00:00:00.000Z');

  db.prepare('INSERT INTO "Device" ("id", "cafeId", "pcNumber") VALUES (?, ?, ?)').run('device-1', 'cafe-1', 1);
  db.prepare('INSERT INTO "Device" ("id", "cafeId", "pcNumber") VALUES (?, ?, ?)').run('device-2', 'cafe-1', 2);
  db.prepare('INSERT INTO "User" ("id", "name", "updatedAt") VALUES (?, ?, ?)')
    .run('user-1', 'Player 1', '2026-01-01T00:00:00.000Z');
  db.prepare('INSERT INTO "User" ("id", "name", "updatedAt") VALUES (?, ?, ?)')
    .run('user-2', 'Player 2', '2026-01-01T00:00:00.000Z');
  const addBooking = db.prepare(`
    INSERT INTO "Booking" ("id", "deviceId", "startTime", "endTime", "totalPrice", "status", "updatedAt")
    VALUES (?, 'device-1', ?, ?, 10, ?, '2026-01-01T00:00:00.000Z')
  `);
  addBooking.run('booking-1', '2026-01-01T10:00:00.000Z', '2026-01-01T11:00:00.000Z', 'CONFIRMED');
  assert.throws(
    () => addBooking.run('booking-overlap', '2026-01-01T10:30:00.000Z', '2026-01-01T11:30:00.000Z', 'PENDING'),
    /no_overlap_booking/,
  );
  addBooking.run('booking-adjacent', '2026-01-01T11:00:00.000Z', '2026-01-01T12:00:00.000Z', 'PENDING');
  addBooking.run('booking-cancelled', '2026-01-01T10:30:00.000Z', '2026-01-01T11:30:00.000Z', 'CANCELLED');
  const addUserBooking = db.prepare(`
    INSERT INTO "Booking" ("id", "deviceId", "userId", "groupId", "startTime", "endTime", "totalPrice", "status", "updatedAt")
    VALUES (?, ?, ?, ?, ?, ?, 10, 'CONFIRMED', '2026-01-01T00:00:00.000Z')
    ON CONFLICT("id") DO NOTHING
  `);
  addUserBooking.run('booking-user-a', 'device-1', 'user-1', 'group-a', '2099-01-01T10:00:00.000Z', '2099-01-01T11:00:00.000Z');
  assert.doesNotThrow(() => addUserBooking.run('booking-user-a', 'device-1', 'user-1', 'group-a', '2099-01-01T10:00:00.000Z', '2099-01-01T11:00:00.000Z'));
  addUserBooking.run('booking-no-group-a', 'device-1', 'user-2', null, '2099-01-01T15:00:00.000Z', '2099-01-01T16:00:00.000Z');
  assert.throws(
    () => addUserBooking.run('booking-no-group-b', 'device-2', 'user-2', null, '2099-01-01T17:00:00.000Z', '2099-01-01T18:00:00.000Z'),
    /active_booking_exists/,
  );
  assert.throws(
    () => addUserBooking.run('booking-user-b', 'device-2', 'user-1', 'group-b', '2099-01-01T12:00:00.000Z', '2099-01-01T13:00:00.000Z'),
    /active_booking_exists/,
  );
  addUserBooking.run('booking-user-group-member', 'device-2', 'user-1', 'group-a', '2099-01-01T12:00:00.000Z', '2099-01-01T13:00:00.000Z');
  assert.throws(
    () => db.prepare('UPDATE "Booking" SET "groupId" = ? WHERE "id" = ?').run('group-b', 'booking-user-group-member'),
    /active_booking_exists/,
  );
  db.prepare('UPDATE "Booking" SET "isWalkIn" = 1 WHERE "id" = ?').run('booking-user-group-member');
  db.prepare('UPDATE "Booking" SET "groupId" = ? WHERE "id" = ?').run('group-b', 'booking-user-group-member');
  assert.throws(
    () => db.prepare('UPDATE "Booking" SET "isWalkIn" = 0 WHERE "id" = ?').run('booking-user-group-member'),
    /active_booking_exists/,
  );
  assert.throws(
    () => db.prepare('UPDATE "Booking" SET "startTime" = ?, "endTime" = ? WHERE "id" = ?').run('2026-01-01T10:30:00.000Z', '2026-01-01T11:30:00.000Z', 'booking-adjacent'),
    /no_overlap_booking/,
  );
  assert.throws(
    () => addBooking.run('booking-reversed', '2026-01-01T13:00:00.000Z', '2026-01-01T12:00:00.000Z', 'PENDING'),
    /booking_time_order/,
  );
  assert.throws(
    () => addBooking.run('booking-bad-status', '2026-01-01T13:00:00.000Z', '2026-01-01T14:00:00.000Z', 'UNKNOWN'),
    /invalid_Booking_status/,
  );
  assert.throws(
    () => db.prepare(`
      INSERT INTO "Booking" ("id", "deviceId", "startTime", "endTime", "totalPrice", "updatedAt")
      VALUES ('booking-missing-device', 'missing-device', '2026-01-01T13:00:00.000Z', '2026-01-01T14:00:00.000Z', 10, '2026-01-01T00:00:00.000Z')
    `).run(),
    /FOREIGN KEY constraint failed/,
  );

  db.prepare('INSERT INTO "AuditLog" ("id", "actorType", "action", "details") VALUES (?, ?, ?, ?)')
    .run('audit-valid', 'SYSTEM', 'test', '{"ok":true}');
  assert.throws(
    () => db.prepare('INSERT INTO "AuditLog" ("id", "actorType", "action", "details") VALUES (?, ?, ?, ?)')
      .run('audit-invalid', 'SYSTEM', 'test', 'not-json'),
    /invalid_audit_details_json/,
  );
  assert.throws(
    () => db.prepare('INSERT INTO "AuditLog" ("id", "actorType", "action") VALUES (?, ?, ?)')
      .run('audit-bad-actor', 'INVALID', 'test'),
    /invalid_AuditLog_actorType/,
  );

  db.prepare(`
    INSERT INTO "Tournament" ("id", "cafeId", "titleAr", "titleEn", "game", "startsAt", "maxPlayers")
    VALUES ('tournament-1', 'cafe-1', 'بطولة', 'Tournament', 'Game', '2026-02-01T00:00:00.000Z', 1)
  `).run();
  const addEntry = db.prepare('INSERT INTO "TournamentEntry" ("tournamentId", "userId") VALUES (?, ?)');
  addEntry.run('tournament-1', 'user-1');
  assert.throws(() => addEntry.run('tournament-1', 'user-2'), /tournament_full/);

  process.stdout.write(`D1 migration verified: ${tables.length} tables, foreign keys, booking overlap/time guards, enum checks, JSON validation, and tournament capacity.\n`);
} finally {
  db.close();
}
