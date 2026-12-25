-- The new messages page: kinds of messages, polls, groups with links, requests, drafts, archive and sending later.
-- Additive and idempotent. Apply before deploying the code that reads it.
-- Plan: plans/feed-and-home/2026-12-25-messages-and-people-plan.md

ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "about" TEXT,
ADD COLUMN IF NOT EXISTS "askedId" TEXT,
ADD COLUMN IF NOT EXISTS "declinedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "inviteApproval" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "inviteCode" TEXT,
ADD COLUMN IF NOT EXISTS "inviteExpiresAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "inviteMaxUses" INTEGER,
ADD COLUMN IF NOT EXISTS "inviteUses" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "photo" TEXT,
ADD COLUMN IF NOT EXISTS "place" TEXT,
ADD COLUMN IF NOT EXISTS "rules" JSONB;

ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "data" JSONB,
ADD COLUMN IF NOT EXISTS "forwardedFromId" TEXT,
ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'TEXT',
ADD COLUMN IF NOT EXISTS "mentions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "silent" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "channel_user_states" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "clearedToSequence" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "draft" TEXT,
ADD COLUMN IF NOT EXISTS "place" TEXT,
ADD COLUMN IF NOT EXISTS "typingAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "unread" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "chat_attachments" ADD COLUMN IF NOT EXISTS "height" INTEGER,
ADD COLUMN IF NOT EXISTS "seconds" INTEGER,
ADD COLUMN IF NOT EXISTS "wave" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN IF NOT EXISTS "width" INTEGER;

CREATE TABLE IF NOT EXISTS "conversation_join_requests" (
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_join_requests_pkey" PRIMARY KEY ("conversationId","userId")
);

CREATE TABLE IF NOT EXISTS "message_hidden" (
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "message_hidden_pkey" PRIMARY KEY ("messageId","userId")
);

CREATE TABLE IF NOT EXISTS "poll_votes" (
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "option" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "poll_votes_pkey" PRIMARY KEY ("messageId","userId","option")
);

CREATE TABLE IF NOT EXISTS "scheduled_messages" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "silent" BOOLEAN NOT NULL DEFAULT false,
    "sendAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scheduled_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "conversation_join_requests_userId_idx" ON "conversation_join_requests"("userId");

CREATE INDEX IF NOT EXISTS "message_hidden_userId_idx" ON "message_hidden"("userId");

CREATE INDEX IF NOT EXISTS "poll_votes_userId_idx" ON "poll_votes"("userId");

CREATE INDEX IF NOT EXISTS "scheduled_messages_channelId_sendAt_idx" ON "scheduled_messages"("channelId", "sendAt");

CREATE INDEX IF NOT EXISTS "scheduled_messages_authorId_idx" ON "scheduled_messages"("authorId");

CREATE UNIQUE INDEX IF NOT EXISTS "conversations_inviteCode_key" ON "conversations"("inviteCode");

CREATE INDEX IF NOT EXISTS "conversations_askedId_idx" ON "conversations"("askedId");

CREATE INDEX IF NOT EXISTS "messages_channelId_updatedAt_idx" ON "messages"("channelId", "updatedAt");

DO $$ BEGIN
  ALTER TABLE "conversation_join_requests" ADD CONSTRAINT "conversation_join_requests_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "conversation_join_requests" ADD CONSTRAINT "conversation_join_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "message_hidden" ADD CONSTRAINT "message_hidden_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "message_hidden" ADD CONSTRAINT "message_hidden_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "scheduled_messages" ADD CONSTRAINT "scheduled_messages_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "scheduled_messages" ADD CONSTRAINT "scheduled_messages_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
