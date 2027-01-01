-- People on a shared note, and those asked in by email. Run once before deploying; safe to run again.
CREATE TABLE IF NOT EXISTS "shared_note_members" (
    "sharedNoteId" TEXT NOT NULL REFERENCES "shared_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "canEdit" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "shared_note_members_pkey" PRIMARY KEY ("sharedNoteId", "userId")
);
CREATE INDEX IF NOT EXISTS "shared_note_members_userId_idx" ON "shared_note_members"("userId");

CREATE TABLE IF NOT EXISTS "shared_note_invites" (
    "sharedNoteId" TEXT NOT NULL REFERENCES "shared_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "email" VARCHAR(254) NOT NULL,
    "canEdit" BOOLEAN NOT NULL DEFAULT false,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "shared_note_invites_pkey" PRIMARY KEY ("sharedNoteId", "email")
);
CREATE UNIQUE INDEX IF NOT EXISTS "shared_note_invites_tokenHash_key" ON "shared_note_invites"("tokenHash");
