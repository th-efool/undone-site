-- Events, shared notes and saves for the cohort pages. Run once before deploying; safe to run again.
ALTER TABLE "study_rooms" ADD COLUMN IF NOT EXISTS "startsAt" TIMESTAMP(3);
ALTER TABLE "study_rooms" ADD COLUMN IF NOT EXISTS "endsAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "study_rooms_cohortId_endsAt_idx" ON "study_rooms"("cohortId", "endsAt");

CREATE TABLE IF NOT EXISTS "room_going" (
    "studyRoomId" TEXT NOT NULL REFERENCES "study_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "room_going_pkey" PRIMARY KEY ("studyRoomId", "userId")
);
CREATE INDEX IF NOT EXISTS "room_going_userId_idx" ON "room_going"("userId");

CREATE TABLE IF NOT EXISTS "shared_notes" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "noteId" TEXT NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "kind" TEXT NOT NULL,
    "open" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "shared_notes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "shared_notes_ownerId_noteId_key" ON "shared_notes"("ownerId", "noteId");

CREATE TABLE IF NOT EXISTS "shared_note_cohorts" (
    "sharedNoteId" TEXT NOT NULL REFERENCES "shared_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "cohortId" TEXT NOT NULL REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hiddenAt" TIMESTAMP(3),
    CONSTRAINT "shared_note_cohorts_pkey" PRIMARY KEY ("sharedNoteId", "cohortId")
);
CREATE INDEX IF NOT EXISTS "shared_note_cohorts_cohortId_createdAt_idx" ON "shared_note_cohorts"("cohortId", "createdAt");

CREATE TABLE IF NOT EXISTS "shared_note_saves" (
    "sharedNoteId" TEXT NOT NULL REFERENCES "shared_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "shared_note_saves_pkey" PRIMARY KEY ("sharedNoteId", "userId")
);
CREATE INDEX IF NOT EXISTS "shared_note_saves_userId_idx" ON "shared_note_saves"("userId");
