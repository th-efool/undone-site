-- Study rooms: bring an older database's studyroom tables up to prisma/schema.prisma. Idempotent, additive only.
-- Found by the live E2E on 2026-12-08: room_participants lacked generation/publicGoal/updatedAt, so every join failed.
-- Apply order: this file, then studyroom-membership-hardening.sql, then studyroom-private-invites.sql.
BEGIN;

ALTER TABLE "room_participants" ADD COLUMN IF NOT EXISTS "generation" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "room_participants" ADD COLUMN IF NOT EXISTS "publicGoal" TEXT;
ALTER TABLE "room_participants" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "study_rooms" ALTER COLUMN "status" SET DEFAULT 'OPEN';

CREATE INDEX IF NOT EXISTS "room_leases_studyRoomId_expiresAt_idx" ON "room_leases" ("studyRoomId", "expiresAt");
CREATE INDEX IF NOT EXISTS "room_leases_expiresAt_idx" ON "room_leases" ("expiresAt");
CREATE INDEX IF NOT EXISTS "room_participants_userId_idx" ON "room_participants" ("userId");
CREATE INDEX IF NOT EXISTS "room_participants_userId_studyRoomId_idx" ON "room_participants" ("userId", "studyRoomId");
CREATE INDEX IF NOT EXISTS "room_restrictions_userId_idx" ON "room_restrictions" ("userId");
CREATE INDEX IF NOT EXISTS "room_restrictions_studyRoomId_expiresAt_idx" ON "room_restrictions" ("studyRoomId", "expiresAt");
CREATE UNIQUE INDEX IF NOT EXISTS "room_restrictions_studyRoomId_userId_key" ON "room_restrictions" ("studyRoomId", "userId");
CREATE UNIQUE INDEX IF NOT EXISTS "study_rooms_slug_key" ON "study_rooms" ("slug");
CREATE INDEX IF NOT EXISTS "study_rooms_ownerId_status_idx" ON "study_rooms" ("ownerId", "status");
CREATE INDEX IF NOT EXISTS "study_rooms_cohortId_status_listing_idx" ON "study_rooms" ("cohortId", "status", "listing");
CREATE INDEX IF NOT EXISTS "study_rooms_listing_status_createdAt_idx" ON "study_rooms" ("listing", "status", "createdAt");

COMMIT;
