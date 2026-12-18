-- Synthetic local-only records for manual Worker smoke tests.
INSERT INTO "Cafe" (
  "id", "slug", "nameEn", "nameAr", "areaEn", "areaAr", "addressEn", "addressAr",
  "taglineEn", "taglineAr", "hoursEn", "hoursAr", "hourlyRate", "nightShiftRate",
  "coverImage", "updatedAt"
) VALUES (
  'test-cafe', 'test-cafe', 'Test Cafe', 'Test Cafe', 'Area', 'Area', 'Address', 'Address',
  'Test', 'Test', 'Hours', 'Hours', 10, 5, '', '2026-01-01T00:00:00.000Z'
) ON CONFLICT("id") DO NOTHING;

INSERT INTO "User" ("id", "name", "updatedAt")
VALUES ('test-player', 'Test Player', '2026-01-01T00:00:00.000Z')
ON CONFLICT("id") DO NOTHING;

INSERT INTO "User" ("id", "name", "updatedAt")
VALUES ('test-player-2', 'Test Player 2', '2026-01-01T00:00:00.000Z')
ON CONFLICT("id") DO NOTHING;

INSERT INTO "Device" ("id", "cafeId", "pcNumber")
VALUES ('test-device-1', 'test-cafe', 1)
ON CONFLICT("id") DO NOTHING;

INSERT INTO "Device" ("id", "cafeId", "pcNumber")
VALUES ('test-device-2', 'test-cafe', 2)
ON CONFLICT("id") DO NOTHING;
