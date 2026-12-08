-- Study rooms: PRIVATE (invite-only) listing and invite links. Idempotent.
-- Plan: plans/studyroom/studyroom-complete-plan-2026-12-08.md (P3, SR-09..11)

ALTER TABLE "study_rooms" ADD COLUMN IF NOT EXISTS "inviteCode" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "study_rooms_inviteCode_key" ON "study_rooms" ("inviteCode");

CREATE TABLE IF NOT EXISTS "room_admissions" (
  "studyRoomId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "grantedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "room_admissions_pkey" PRIMARY KEY ("studyRoomId", "userId"),
  CONSTRAINT "room_admissions_studyRoomId_fkey" FOREIGN KEY ("studyRoomId")
    REFERENCES "study_rooms" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "room_admissions_userId_idx" ON "room_admissions" ("userId");
