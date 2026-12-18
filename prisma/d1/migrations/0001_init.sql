-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "telegramChatId" TEXT,
    "botLocale" TEXT,
    "fullName" TEXT,
    "nickname" TEXT,
    "nicknameKey" TEXT,
    "termsAcceptedAt" DATETIME,
    "homeCity" TEXT,
    "isVip" BOOLEAN NOT NULL DEFAULT false,
    "strikesCount" INTEGER NOT NULL DEFAULT 0,
    "isBanned" BOOLEAN NOT NULL DEFAULT false,
    "bannedUntil" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "LoginRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shortId" TEXT NOT NULL,
    "code" INTEGER NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "locale" TEXT NOT NULL DEFAULT 'ar',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "telegramUserId" TEXT,
    "userId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    CONSTRAINT "LoginRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Cafe" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT 'damascus',
    "areaEn" TEXT NOT NULL,
    "areaAr" TEXT NOT NULL,
    "addressEn" TEXT NOT NULL,
    "addressAr" TEXT NOT NULL,
    "latitude" REAL,
    "longitude" REAL,
    "taglineEn" TEXT NOT NULL,
    "taglineAr" TEXT NOT NULL,
    "hoursEn" TEXT NOT NULL,
    "hoursAr" TEXT NOT NULL,
    "openMin" INTEGER,
    "closeMin" INTEGER,
    "summarySentOn" TEXT,
    "subPlan" TEXT,
    "subEndsAt" DATETIME,
    "subPaused" BOOLEAN NOT NULL DEFAULT false,
    "subWarnedAt" DATETIME,
    "subExpiredAt" DATETIME,
    "noShiftAlertAt" DATETIME,
    "hourlyRate" DECIMAL NOT NULL,
    "nightShiftRate" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'SYP',
    "coverImage" TEXT NOT NULL,
    "logoImage" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "searchVisible" BOOLEAN NOT NULL DEFAULT false,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ArenaOffer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cafeId" TEXT NOT NULL,
    "hours" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'package',
    "price" DECIMAL NOT NULL,
    "stationType" TEXT NOT NULL DEFAULT '',
    "noteAr" TEXT NOT NULL DEFAULT '',
    "noteEn" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ArenaOffer_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PlayerBadge" (
    "cafeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "badge" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("cafeId", "userId"),
    CONSTRAINT "PlayerBadge_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlayerBadge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ArenaBan" (
    "cafeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "until" DATETIME,
    "reason" TEXT NOT NULL,
    "byUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("cafeId", "userId"),
    CONSTRAINT "ArenaBan_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ArenaBan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BookingMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookingId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "messageId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BookingMessage_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TelegramPending" (
    "chatId" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "text" TEXT,
    "expiresAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CafeSection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cafeId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "titleEn" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "bodyEn" TEXT NOT NULL,
    "bodyAr" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "CafeSection_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StationGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cafeId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "type" TEXT NOT NULL DEFAULT 'PC',
    "nameAr" TEXT NOT NULL DEFAULT '',
    "nameEn" TEXT NOT NULL DEFAULT '',
    "noteAr" TEXT NOT NULL DEFAULT '',
    "noteEn" TEXT NOT NULL DEFAULT '',
    "isVip" BOOLEAN NOT NULL DEFAULT false,
    "cpu" TEXT NOT NULL DEFAULT '',
    "gpu" TEXT NOT NULL DEFAULT '',
    "ram" TEXT NOT NULL DEFAULT '',
    "storage" TEXT NOT NULL DEFAULT '',
    "screen" TEXT NOT NULL DEFAULT '',
    "refreshHz" INTEGER,
    "controllers" INTEGER,
    "keyboard" TEXT NOT NULL DEFAULT '',
    "mouse" TEXT NOT NULL DEFAULT '',
    "headset" TEXT NOT NULL DEFAULT '',
    "chair" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StationGroup_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Device" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cafeId" TEXT NOT NULL,
    "pcNumber" INTEGER NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'PC',
    "label" TEXT,
    "hourlyRate" DECIMAL,
    "nightRate" DECIMAL,
    "staticIp" TEXT,
    "powerStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "isMaintenance" BOOLEAN NOT NULL DEFAULT false,
    "specs" TEXT,
    "groupId" TEXT,
    "lastPingAt" DATETIME,
    "archivedAt" DATETIME,
    CONSTRAINT "Device_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "StationGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Device_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "isWalkIn" BOOLEAN NOT NULL DEFAULT false,
    "guestName" TEXT,
    "deviceId" TEXT NOT NULL,
    "startTime" DATETIME NOT NULL,
    "endTime" DATETIME NOT NULL,
    "actualStart" DATETIME,
    "actualEnd" DATETIME,
    "totalPrice" DECIMAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "snackNotes" TEXT,
    "confirmedAt" DATETIME,
    "cancelledAt" DATETIME,
    "cancelledBy" TEXT,
    "cancelReason" TEXT,
    "reminderSentAt" DATETIME,
    "stillComingAt" DATETIME,
    "ratingAskedAt" DATETIME,
    "groupId" TEXT,
    "locale" TEXT NOT NULL DEFAULT 'ar',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Booking_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SnackItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "price" DECIMAL NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT true
);

-- CreateTable
CREATE TABLE "BookingSnack" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookingId" TEXT NOT NULL,
    "snackItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL NOT NULL,
    CONSTRAINT "BookingSnack_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "BookingSnack_snackItemId_fkey" FOREIGN KEY ("snackItemId") REFERENCES "SnackItem" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PricingSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "hourlyRate" DECIMAL NOT NULL,
    "nightShiftRate" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'SYP',
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorType" TEXT NOT NULL,
    "actorEmail" TEXT,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "details" TEXT,
    "cafeId" TEXT,
    "shiftId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StaffShift" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cafeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" DATETIME,
    "autoStarted" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "StaffShift_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StaffShift_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Game" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "genreEn" TEXT NOT NULL,
    "genreAr" TEXT NOT NULL,
    "imageUrl" TEXT,
    "ownerCafeId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Game_ownerCafeId_fkey" FOREIGN KEY ("ownerCafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CafeGame" (
    "cafeId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,

    PRIMARY KEY ("cafeId", "gameId"),
    CONSTRAINT "CafeGame_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CafeGame_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ArenaMember" (
    "cafeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'OWNER',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("cafeId", "userId"),
    CONSTRAINT "ArenaMember_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ArenaMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ArenaImage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cafeId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BLOB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ArenaImage_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FreeWatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cafeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "stationType" TEXT NOT NULL DEFAULT '',
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FreeWatch_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FreeWatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ArenaReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cafeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "comment" TEXT,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ArenaReview_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ArenaReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Tournament" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cafeId" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "startsAt" DATETIME NOT NULL,
    "maxPlayers" INTEGER NOT NULL,
    "fee" DECIMAL NOT NULL DEFAULT 0,
    "prizeAr" TEXT NOT NULL DEFAULT '',
    "prizeEn" TEXT NOT NULL DEFAULT '',
    "noteAr" TEXT NOT NULL DEFAULT '',
    "noteEn" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Tournament_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TournamentEntry" (
    "tournamentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("tournamentId", "userId"),
    CONSTRAINT "TournamentEntry_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TournamentEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ArenaFollow" (
    "cafeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("cafeId", "userId"),
    CONSTRAINT "ArenaFollow_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ArenaFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ArenaRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "stations" INTEGER NOT NULL,
    "software" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "cafeSlug" TEXT,
    "reply" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" DATETIME,
    CONSTRAINT "ArenaRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "JobRun" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "doneAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "User_telegramChatId_key" ON "User"("telegramChatId");

-- CreateIndex
CREATE UNIQUE INDEX "User_nicknameKey_key" ON "User"("nicknameKey");

-- CreateIndex
CREATE UNIQUE INDEX "LoginRequest_shortId_key" ON "LoginRequest"("shortId");

-- CreateIndex
CREATE INDEX "LoginRequest_telegramUserId_status_idx" ON "LoginRequest"("telegramUserId", "status");

-- CreateIndex
CREATE INDEX "LoginRequest_expiresAt_idx" ON "LoginRequest"("expiresAt");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Cafe_slug_key" ON "Cafe"("slug");

-- CreateIndex
CREATE INDEX "Cafe_city_idx" ON "Cafe"("city");

-- CreateIndex
CREATE INDEX "ArenaOffer_cafeId_position_idx" ON "ArenaOffer"("cafeId", "position");

-- CreateIndex
CREATE INDEX "PlayerBadge_userId_idx" ON "PlayerBadge"("userId");

-- CreateIndex
CREATE INDEX "ArenaBan_userId_idx" ON "ArenaBan"("userId");

-- CreateIndex
CREATE INDEX "BookingMessage_bookingId_idx" ON "BookingMessage"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "CafeSection_cafeId_position_key" ON "CafeSection"("cafeId", "position");

-- CreateIndex
CREATE INDEX "StationGroup_cafeId_position_idx" ON "StationGroup"("cafeId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Device_cafeId_pcNumber_key" ON "Device"("cafeId", "pcNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Device_cafeId_staticIp_key" ON "Device"("cafeId", "staticIp");

-- CreateIndex
CREATE INDEX "Booking_deviceId_startTime_idx" ON "Booking"("deviceId", "startTime");

-- CreateIndex
CREATE INDEX "Booking_userId_status_idx" ON "Booking"("userId", "status");

-- CreateIndex
CREATE INDEX "Booking_status_endTime_idx" ON "Booking"("status", "endTime");

-- CreateIndex
CREATE INDEX "Booking_status_startTime_idx" ON "Booking"("status", "startTime");

-- CreateIndex
CREATE INDEX "BookingSnack_bookingId_idx" ON "BookingSnack"("bookingId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_cafeId_createdAt_idx" ON "AuditLog"("cafeId", "createdAt");

-- CreateIndex
CREATE INDEX "StaffShift_cafeId_startedAt_idx" ON "StaffShift"("cafeId", "startedAt");

-- CreateIndex
CREATE INDEX "StaffShift_userId_idx" ON "StaffShift"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Game_slug_key" ON "Game"("slug");

-- CreateIndex
CREATE INDEX "Game_ownerCafeId_idx" ON "Game"("ownerCafeId");

-- CreateIndex
CREATE INDEX "CafeGame_gameId_idx" ON "CafeGame"("gameId");

-- CreateIndex
CREATE INDEX "ArenaMember_userId_idx" ON "ArenaMember"("userId");

-- CreateIndex
CREATE INDEX "ArenaImage_cafeId_kind_idx" ON "ArenaImage"("cafeId", "kind");

-- CreateIndex
CREATE INDEX "FreeWatch_expiresAt_idx" ON "FreeWatch"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "FreeWatch_cafeId_userId_key" ON "FreeWatch"("cafeId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "ArenaReview_bookingId_key" ON "ArenaReview"("bookingId");

-- CreateIndex
CREATE INDEX "ArenaReview_cafeId_createdAt_idx" ON "ArenaReview"("cafeId", "createdAt");

-- CreateIndex
CREATE INDEX "Tournament_cafeId_startsAt_idx" ON "Tournament"("cafeId", "startsAt");

-- CreateIndex
CREATE INDEX "TournamentEntry_userId_idx" ON "TournamentEntry"("userId");

-- CreateIndex
CREATE INDEX "ArenaFollow_userId_idx" ON "ArenaFollow"("userId");

-- CreateIndex
CREATE INDEX "ArenaRequest_status_createdAt_idx" ON "ArenaRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ArenaRequest_userId_idx" ON "ArenaRequest"("userId");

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
