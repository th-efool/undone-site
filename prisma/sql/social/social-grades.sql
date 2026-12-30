-- XP behind the grades, with what everybody has earned so far. Safe to run again, before or after a deploy: it only ever raises.
ALTER TABLE "social_profiles" ADD COLUMN IF NOT EXISTS "xp" INTEGER NOT NULL DEFAULT 0;
UPDATE "social_profiles" p SET "xp" = GREATEST(p."xp", (
  COALESCE((SELECT SUM(LEAST(6, GREATEST(d.pieces, d.seconds / 300)) + CASE WHEN d.done THEN 10 + CASE WHEN d.nth <= 3 THEN 10 ELSE 0 END ELSE 0 END)
    FROM (SELECT pieces, seconds, done, ROW_NUMBER() OVER (PARTITION BY date_trunc('week', day::date), done ORDER BY day) AS nth FROM "activity_days" WHERE "userId" = p."userId") d), 0)
  + 5 * (SELECT COUNT(DISTINCT day) FROM "side_by_side" WHERE "lowId" = p."userId" OR "highId" = p."userId")
  + 3 * (SELECT COUNT(DISTINCT day) FROM "nudges" WHERE "fromId" = p."userId" AND kind = 'NUDGE' AND "answeredAt" IS NOT NULL)
  + 2 * (SELECT COUNT(DISTINCT day) FROM "nudges" WHERE "fromId" = p."userId" AND kind = 'CHEER')
  + 2 * (SELECT COUNT(DISTINCT day) FROM "nudges" WHERE "toId" = p."userId" AND kind = 'CHEER')
  + 25 * (SELECT COUNT(*) FROM "pledge_members" m JOIN "pledges" g ON g.id = m."pledgeId" WHERE m."userId" = p."userId" AND g.status = 'KEPT')
)::int);
