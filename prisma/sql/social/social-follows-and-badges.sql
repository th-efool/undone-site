-- Following, who sees what, badges, evenings side by side, and reporting somebody.
-- Additive and idempotent. Apply after social-foundation.sql and before deploying the code that reads it.
-- Plan: plans/feed-and-home/2026-12-25-messages-and-people-plan.md

ALTER TABLE "social_profiles" ADD COLUMN IF NOT EXISTS "askMe" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "hereAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "invitedById" TEXT,
ADD COLUMN IF NOT EXISTS "open" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "pinnedBadges" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "privacy" JSONB;

ALTER TABLE "activity_days" ADD COLUMN IF NOT EXISTS "doneMinute" INTEGER;

CREATE TABLE IF NOT EXISTS "follows" (
    "followerId" TEXT NOT NULL,
    "followeeId" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "follows_pkey" PRIMARY KEY ("followerId","followeeId")
);

CREATE TABLE IF NOT EXISTS "badges" (
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "tier" INTEGER NOT NULL DEFAULT 1,
    "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3),

    CONSTRAINT "badges_pkey" PRIMARY KEY ("userId","key")
);

CREATE TABLE IF NOT EXISTS "side_by_side" (
    "lowId" TEXT NOT NULL,
    "highId" TEXT NOT NULL,
    "day" TEXT NOT NULL,

    CONSTRAINT "side_by_side_pkey" PRIMARY KEY ("lowId","highId","day")
);

CREATE TABLE IF NOT EXISTS "person_reports" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "person_reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "togethers" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "channelId" TEXT,
    "messageId" TEXT,
    "minutes" INTEGER NOT NULL,
    "place" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "togethers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "together_seats" (
    "togetherId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "doing" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "went" TEXT,

    CONSTRAINT "together_seats_pkey" PRIMARY KEY ("togetherId","userId")
);

CREATE INDEX IF NOT EXISTS "follows_followeeId_acceptedAt_idx" ON "follows"("followeeId", "acceptedAt");

CREATE INDEX IF NOT EXISTS "side_by_side_highId_idx" ON "side_by_side"("highId");

CREATE INDEX IF NOT EXISTS "person_reports_personId_idx" ON "person_reports"("personId");

CREATE INDEX IF NOT EXISTS "person_reports_reporterId_idx" ON "person_reports"("reporterId");

CREATE INDEX IF NOT EXISTS "togethers_hostId_endsAt_idx" ON "togethers"("hostId", "endsAt");

CREATE INDEX IF NOT EXISTS "togethers_endsAt_idx" ON "togethers"("endsAt");

CREATE INDEX IF NOT EXISTS "togethers_channelId_endsAt_idx" ON "togethers"("channelId", "endsAt");

CREATE INDEX IF NOT EXISTS "together_seats_userId_joinedAt_idx" ON "together_seats"("userId", "joinedAt");

DO $$ BEGIN
  ALTER TABLE "follows" ADD CONSTRAINT "follows_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "follows" ADD CONSTRAINT "follows_followeeId_fkey" FOREIGN KEY ("followeeId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "badges" ADD CONSTRAINT "badges_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "side_by_side" ADD CONSTRAINT "side_by_side_lowId_fkey" FOREIGN KEY ("lowId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "side_by_side" ADD CONSTRAINT "side_by_side_highId_fkey" FOREIGN KEY ("highId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "person_reports" ADD CONSTRAINT "person_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "person_reports" ADD CONSTRAINT "person_reports_personId_fkey" FOREIGN KEY ("personId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "togethers" ADD CONSTRAINT "togethers_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "together_seats" ADD CONSTRAINT "together_seats_togetherId_fkey" FOREIGN KEY ("togetherId") REFERENCES "togethers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "together_seats" ADD CONSTRAINT "together_seats_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Two people who were friends already follow each other. A friend request that is still open becomes a request to follow.
INSERT INTO "follows" ("followerId", "followeeId", "acceptedAt", "createdAt")
SELECT "lowId", "highId", "acceptedAt", "createdAt" FROM "friendships" WHERE "acceptedAt" IS NOT NULL
UNION ALL
SELECT "highId", "lowId", "acceptedAt", "createdAt" FROM "friendships" WHERE "acceptedAt" IS NOT NULL
UNION ALL
SELECT "requesterId", CASE WHEN "requesterId" = "lowId" THEN "highId" ELSE "lowId" END, NULL, "createdAt" FROM "friendships" WHERE "acceptedAt" IS NULL
ON CONFLICT DO NOTHING;
DELETE FROM "friendships" WHERE "acceptedAt" IS NULL;
