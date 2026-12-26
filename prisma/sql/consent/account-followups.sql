-- Follow-ups for accounts and cohorts. Idempotent, only adds. Apply before deploying the code that reads it.

-- New invite links of cohorts end after a month. Links from before have no date and keep working.
ALTER TABLE "cohorts" ADD COLUMN IF NOT EXISTS "inviteExpiresAt" TIMESTAMP(3);
