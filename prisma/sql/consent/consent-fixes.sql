-- Nobody gets into something, or has something done to them, without their yes.
-- Idempotent. Apply before deploying the code that reads it.

-- Removed from a group by the people who run it; leaving by yourself does not set it.
ALTER TABLE "conversation_participants" ADD COLUMN IF NOT EXISTS "removedAt" TIMESTAMP(3);

-- An owner who leaves offers their room; nobody accepts in time, it closes.
ALTER TABLE "room_ownership_transfers" ADD COLUMN IF NOT EXISTS "leaving" BOOLEAN NOT NULL DEFAULT false;

-- Taken out of a cohort by whoever runs it.
CREATE TABLE IF NOT EXISTS "cohort_removals" (
  "cohortId" TEXT NOT NULL REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("cohortId", "userId")
);
CREATE INDEX IF NOT EXISTS "cohort_removals_userId_idx" ON "cohort_removals"("userId");

-- The shared guest account is many visitors at once, so it has no friends and no GitHub.
DELETE FROM "personal_workspace_github_connections" USING "users" u WHERE u.email IN ('guest@undone.com', 'guest@sidequesthq.com') AND u.id = "userId";
DELETE FROM "friendships" USING "users" u WHERE u.email IN ('guest@undone.com', 'guest@sidequesthq.com') AND u.id IN ("lowId", "highId");
DELETE FROM "follows" USING "users" u WHERE u.email IN ('guest@undone.com', 'guest@sidequesthq.com') AND u.id IN ("followerId", "followeeId");
