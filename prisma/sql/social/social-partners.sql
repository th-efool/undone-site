-- Partners (whose days I see and who may nudge me), the word on a bracelet, and when the page last asked something. Safe to run again.
ALTER TABLE "friendships" ADD COLUMN IF NOT EXISTS "partnerById" TEXT;
ALTER TABLE "friendships" ADD COLUMN IF NOT EXISTS "partnerAskedAt" TIMESTAMP(3);
ALTER TABLE "friendships" ADD COLUMN IF NOT EXISTS "partnerAt" TIMESTAMP(3);
ALTER TABLE "friendships" ADD COLUMN IF NOT EXISTS "partnerNoId" TEXT;
ALTER TABLE "friendships" ADD COLUMN IF NOT EXISTS "word" TEXT;
ALTER TABLE "social_profiles" ADD COLUMN IF NOT EXISTS "prompts" JSONB;
