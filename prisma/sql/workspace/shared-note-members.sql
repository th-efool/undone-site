-- People on a shared note and editing by link. Run once before deploying; safe to run again.
ALTER TABLE "shared_notes" ADD COLUMN IF NOT EXISTS "linkEdit" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "shared_note_members" (
    "sharedNoteId" TEXT NOT NULL REFERENCES "shared_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "canEdit" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "shared_note_members_pkey" PRIMARY KEY ("sharedNoteId", "userId")
);
CREATE INDEX IF NOT EXISTS "shared_note_members_userId_idx" ON "shared_note_members"("userId");
