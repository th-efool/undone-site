-- Body doubling: friends, streaks, nudges, pledges, gems, moments, and the reusable invite link of a cohort.
-- Additive and idempotent. Apply before deploying the code that reads it.
-- Plan: plans/feed-and-home/2026-12-23-body-doubling-plan.md

ALTER TABLE "cohorts" ADD COLUMN IF NOT EXISTS "inviteCode" TEXT;

CREATE TABLE IF NOT EXISTS "social_profiles" (
    "userId" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "friendCode" TEXT NOT NULL,
    "goal" INTEGER NOT NULL DEFAULT 3,
    "gems" INTEGER NOT NULL DEFAULT 0,
    "restores" INTEGER NOT NULL DEFAULT 1,
    "extra" INTEGER NOT NULL DEFAULT 0,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "longestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastDoneDay" TEXT,
    "lostStreak" INTEGER NOT NULL DEFAULT 0,
    "lostDays" INTEGER NOT NULL DEFAULT 0,
    "lostOn" TEXT,
    "learningSince" TIMESTAMP(3),
    "seenAt" TIMESTAMP(3),
    "learningWith" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "social_profiles_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE IF NOT EXISTS "activity_days" (
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL DEFAULT 0,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "goal" INTEGER NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "restored" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "activity_days_pkey" PRIMARY KEY ("userId","day")
);

CREATE TABLE IF NOT EXISTS "friendships" (
    "id" TEXT NOT NULL,
    "lowId" TEXT NOT NULL,
    "highId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "friendships_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "nudges" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'NUDGE',
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nudges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "pledges" (
    "id" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "cohortId" TEXT,
    "minutes" INTEGER,
    "days" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "endsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pledges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "pledge_members" (
    "pledgeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "done" INTEGER NOT NULL DEFAULT 0,
    "target" INTEGER NOT NULL,
    "lastDay" TEXT,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "pledge_members_pkey" PRIMARY KEY ("pledgeId","userId")
);

CREATE TABLE IF NOT EXISTS "gem_entries" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gem_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "social_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "social_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "social_profiles_friendCode_key" ON "social_profiles"("friendCode");

CREATE INDEX IF NOT EXISTS "friendships_highId_idx" ON "friendships"("highId");

CREATE UNIQUE INDEX IF NOT EXISTS "friendships_lowId_highId_key" ON "friendships"("lowId", "highId");

CREATE INDEX IF NOT EXISTS "nudges_toId_day_idx" ON "nudges"("toId", "day");

CREATE UNIQUE INDEX IF NOT EXISTS "nudges_fromId_toId_day_kind_key" ON "nudges"("fromId", "toId", "day", "kind");

CREATE INDEX IF NOT EXISTS "pledge_members_userId_idx" ON "pledge_members"("userId");

CREATE UNIQUE INDEX IF NOT EXISTS "gem_entries_userId_reason_ref_key" ON "gem_entries"("userId", "reason", "ref");

CREATE INDEX IF NOT EXISTS "social_events_userId_createdAt_idx" ON "social_events"("userId", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "social_events_userId_key_key" ON "social_events"("userId", "key");

CREATE UNIQUE INDEX IF NOT EXISTS "cohorts_inviteCode_key" ON "cohorts"("inviteCode");

DO $$ BEGIN
  ALTER TABLE "social_profiles" ADD CONSTRAINT "social_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "activity_days" ADD CONSTRAINT "activity_days_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "friendships" ADD CONSTRAINT "friendships_lowId_fkey" FOREIGN KEY ("lowId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "friendships" ADD CONSTRAINT "friendships_highId_fkey" FOREIGN KEY ("highId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "nudges" ADD CONSTRAINT "nudges_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "nudges" ADD CONSTRAINT "nudges_toId_fkey" FOREIGN KEY ("toId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "pledges" ADD CONSTRAINT "pledges_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "pledge_members" ADD CONSTRAINT "pledge_members_pledgeId_fkey" FOREIGN KEY ("pledgeId") REFERENCES "pledges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "pledge_members" ADD CONSTRAINT "pledge_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "gem_entries" ADD CONSTRAINT "gem_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "social_events" ADD CONSTRAINT "social_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- The daily group photo: how people look, when they got in, excuses, and what friends hand each other.
ALTER TABLE "social_profiles" ADD COLUMN IF NOT EXISTS "look" JSONB;
ALTER TABLE "activity_days" ADD COLUMN IF NOT EXISTS "doneAt" TIMESTAMP(3);
ALTER TABLE "activity_days" ADD COLUMN IF NOT EXISTS "look" JSONB;
ALTER TABLE "nudges" ADD COLUMN IF NOT EXISTS "excuse" TEXT;

CREATE TABLE IF NOT EXISTS "social_parcels" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "item" TEXT,
    "text" TEXT,
    "day" TEXT,
    "openedAt" TIMESTAMP(3),
    "right" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "social_parcels_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "social_parcels_fromId_toId_kind_key_key" ON "social_parcels"("fromId", "toId", "kind", "key");
CREATE INDEX IF NOT EXISTS "social_parcels_toId_createdAt_idx" ON "social_parcels"("toId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "social_parcels" ADD CONSTRAINT "social_parcels_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "social_parcels" ADD CONSTRAINT "social_parcels_toId_fkey" FOREIGN KEY ("toId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
