export type PlanTier = 'FREE' | 'PRO' | 'PRO_PLUS' | 'ELITE' | 'ELITE_PLUS';
export type EffectiveTier = 'GUEST' | PlanTier;
export type PaidTier = Exclude<PlanTier, 'FREE'>;
export type BillingCycle = 'monthly' | 'yearly';

export interface TierLimits {
  tier: EffectiveTier;
  label: string;
  tagline: string;
  monthlyPriceUsd: number;
  yearlyPriceUsd: number;
  isFamilyPlan: boolean;
  maxFamilySeats: number;
  /** Benefit rank used to compare inherited vs owned benefits (PRO_PLUS -> PRO rank, ELITE_PLUS -> ELITE rank). */
  benefitRank: number;
  cohortIntakesPer30Days: number;
  maxConcurrentAiRuns: number;
  aiTurnsPerHour: number;
  maxPdfBytes: number;
  pdfUploadsPerDay: number;
  youtubeSearchesPerHour: number;
  youtubeLookupsPerHour: number;
  githubSyncAllowed: boolean;
  githubPublishesPerHour: number;
  maxGithubPublishBytes: number;
  maxSharedNotes: number;
  /** People who may change one shared note, besides its owner. */
  maxNoteEditors: number;
  /** Letting everybody with the link change a note. */
  noteLinkEditing: boolean;
  shareContentUpdatesPerHour: number;
  mcpCloudAllowed: boolean;
  mcpMaxKeys: number;
  mcpLeasesPerHour: number;
  mcpHostedHttpAllowed: boolean;
  mcpHostedHttpCallsPerHour: number;
  mcpCohortCallsPerHour: number;
  studyRoomMaxOpenStandalone: number;
  studyRoomMaxCapacity: number;
  studyRoomCreationsPerDay: number;
  chatMaxFileBytes: number;
  chatDailyFileBytes: number;
  feedRequestsPerHour: number;
  registerPerIpPerHour: number;
}

const MIB = 1024 * 1024;
const MB = 1_000_000;

export const TIER_LIMITS: Record<EffectiveTier, TierLimits> = {
  GUEST: {
    tier: 'GUEST',
    label: 'Guest',
    tagline: 'Preview learning paths and public notes',
    monthlyPriceUsd: 0,
    yearlyPriceUsd: 0,
    isFamilyPlan: false,
    maxFamilySeats: 0,
    benefitRank: 0,
    cohortIntakesPer30Days: 0,
    maxConcurrentAiRuns: 0,
    aiTurnsPerHour: 0,
    maxPdfBytes: 0,
    pdfUploadsPerDay: 0,
    youtubeSearchesPerHour: 3,
    youtubeLookupsPerHour: 20,
    githubSyncAllowed: false,
    githubPublishesPerHour: 0,
    maxGithubPublishBytes: 0,
    maxSharedNotes: 0,
    maxNoteEditors: 0,
    noteLinkEditing: false,
    shareContentUpdatesPerHour: 0,
    mcpCloudAllowed: false,
    mcpMaxKeys: 0,
    mcpLeasesPerHour: 0,
    mcpHostedHttpAllowed: false,
    mcpHostedHttpCallsPerHour: 0,
    mcpCohortCallsPerHour: 0,
    studyRoomMaxOpenStandalone: 0,
    studyRoomMaxCapacity: 0,
    studyRoomCreationsPerDay: 0,
    chatMaxFileBytes: 0,
    chatDailyFileBytes: 0,
    feedRequestsPerHour: 120,
    registerPerIpPerHour: 10,
  },
  FREE: {
    tier: 'FREE',
    label: 'Free',
    tagline: 'Local-first notes, canvas, and starter AI learning',
    monthlyPriceUsd: 0,
    yearlyPriceUsd: 0,
    isFamilyPlan: false,
    maxFamilySeats: 0,
    benefitRank: 1,
    cohortIntakesPer30Days: 2,
    maxConcurrentAiRuns: 1,
    aiTurnsPerHour: 30,
    maxPdfBytes: 10 * MIB,
    pdfUploadsPerDay: 3,
    youtubeSearchesPerHour: 10,
    youtubeLookupsPerHour: 60,
    githubSyncAllowed: true,
    githubPublishesPerHour: 20,
    maxGithubPublishBytes: Math.floor(1.5 * MIB),
    maxSharedNotes: 3,
    maxNoteEditors: 2,
    noteLinkEditing: false,
    shareContentUpdatesPerHour: 60,
    mcpCloudAllowed: false,
    mcpMaxKeys: 0,
    mcpLeasesPerHour: 0,
    mcpHostedHttpAllowed: false,
    mcpHostedHttpCallsPerHour: 0,
    mcpCohortCallsPerHour: 0,
    studyRoomMaxOpenStandalone: 1,
    studyRoomMaxCapacity: 8,
    studyRoomCreationsPerDay: 2,
    chatMaxFileBytes: 10 * MB,
    chatDailyFileBytes: 25 * MB,
    feedRequestsPerHour: 600,
    registerPerIpPerHour: 20,
  },
  PRO: {
    tier: 'PRO',
    label: 'Pro',
    tagline: 'Notes MCP for your local AI agents, larger uploads, higher quotas',
    monthlyPriceUsd: 9,
    yearlyPriceUsd: 84,
    isFamilyPlan: false,
    maxFamilySeats: 0,
    benefitRank: 2,
    cohortIntakesPer30Days: 20,
    maxConcurrentAiRuns: 2,
    aiTurnsPerHour: 180,
    maxPdfBytes: 25 * MIB,
    pdfUploadsPerDay: 25,
    youtubeSearchesPerHour: 60,
    youtubeLookupsPerHour: 400,
    githubSyncAllowed: true,
    githubPublishesPerHour: 120,
    maxGithubPublishBytes: 4 * MIB,
    maxSharedNotes: 50,
    maxNoteEditors: 10,
    noteLinkEditing: true,
    shareContentUpdatesPerHour: 300,
    mcpCloudAllowed: true,
    mcpMaxKeys: 3,
    mcpLeasesPerHour: 60,
    mcpHostedHttpAllowed: false,
    mcpHostedHttpCallsPerHour: 0,
    mcpCohortCallsPerHour: 300,
    studyRoomMaxOpenStandalone: 5,
    studyRoomMaxCapacity: 25,
    studyRoomCreationsPerDay: 10,
    chatMaxFileBytes: 25 * MB,
    chatDailyFileBytes: 250 * MB,
    feedRequestsPerHour: 1200,
    registerPerIpPerHour: 40,
  },
  PRO_PLUS: {
    tier: 'PRO_PLUS',
    label: 'Pro+ Family',
    tagline: 'Pro benefits for up to 6 people with shared family billing',
    monthlyPriceUsd: 19,
    yearlyPriceUsd: 180,
    isFamilyPlan: true,
    maxFamilySeats: 6,
    benefitRank: 2,
    cohortIntakesPer30Days: 20,
    maxConcurrentAiRuns: 2,
    aiTurnsPerHour: 180,
    maxPdfBytes: 25 * MIB,
    pdfUploadsPerDay: 25,
    youtubeSearchesPerHour: 60,
    youtubeLookupsPerHour: 400,
    githubSyncAllowed: true,
    githubPublishesPerHour: 120,
    maxGithubPublishBytes: 4 * MIB,
    maxSharedNotes: 50,
    maxNoteEditors: 10,
    noteLinkEditing: true,
    shareContentUpdatesPerHour: 300,
    mcpCloudAllowed: true,
    mcpMaxKeys: 3,
    mcpLeasesPerHour: 60,
    mcpHostedHttpAllowed: false,
    mcpHostedHttpCallsPerHour: 0,
    mcpCohortCallsPerHour: 300,
    studyRoomMaxOpenStandalone: 5,
    studyRoomMaxCapacity: 25,
    studyRoomCreationsPerDay: 10,
    chatMaxFileBytes: 25 * MB,
    chatDailyFileBytes: 250 * MB,
    feedRequestsPerHour: 1200,
    registerPerIpPerHour: 40,
  },
  ELITE: {
    tier: 'ELITE',
    label: 'Elite',
    tagline: 'Hosted Remote HTTP MCP, maximum AI throughput, and priority study rooms',
    monthlyPriceUsd: 24,
    yearlyPriceUsd: 228,
    isFamilyPlan: false,
    maxFamilySeats: 0,
    benefitRank: 3,
    cohortIntakesPer30Days: 100,
    maxConcurrentAiRuns: 4,
    aiTurnsPerHour: 600,
    maxPdfBytes: 50 * MIB,
    pdfUploadsPerDay: 100,
    youtubeSearchesPerHour: 200,
    youtubeLookupsPerHour: 1200,
    githubSyncAllowed: true,
    githubPublishesPerHour: 300,
    maxGithubPublishBytes: 4 * MIB,
    maxSharedNotes: 500,
    maxNoteEditors: 25,
    noteLinkEditing: true,
    shareContentUpdatesPerHour: 900,
    mcpCloudAllowed: true,
    mcpMaxKeys: 10,
    mcpLeasesPerHour: 180,
    mcpHostedHttpAllowed: true,
    mcpHostedHttpCallsPerHour: 300,
    mcpCohortCallsPerHour: 1200,
    studyRoomMaxOpenStandalone: 15,
    studyRoomMaxCapacity: 50,
    studyRoomCreationsPerDay: 30,
    chatMaxFileBytes: 50 * MB,
    chatDailyFileBytes: 1000 * MB,
    feedRequestsPerHour: 2400,
    registerPerIpPerHour: 60,
  },
  ELITE_PLUS: {
    tier: 'ELITE_PLUS',
    label: 'Elite+ Family',
    tagline: 'Elite benefits & Hosted HTTP MCP for up to 6 people',
    monthlyPriceUsd: 45,
    yearlyPriceUsd: 432,
    isFamilyPlan: true,
    maxFamilySeats: 6,
    benefitRank: 3,
    cohortIntakesPer30Days: 100,
    maxConcurrentAiRuns: 4,
    aiTurnsPerHour: 600,
    maxPdfBytes: 50 * MIB,
    pdfUploadsPerDay: 100,
    youtubeSearchesPerHour: 200,
    youtubeLookupsPerHour: 1200,
    githubSyncAllowed: true,
    githubPublishesPerHour: 300,
    maxGithubPublishBytes: 4 * MIB,
    maxSharedNotes: 500,
    maxNoteEditors: 25,
    noteLinkEditing: true,
    shareContentUpdatesPerHour: 900,
    mcpCloudAllowed: true,
    mcpMaxKeys: 10,
    mcpLeasesPerHour: 180,
    mcpHostedHttpAllowed: true,
    mcpHostedHttpCallsPerHour: 300,
    mcpCohortCallsPerHour: 1200,
    studyRoomMaxOpenStandalone: 15,
    studyRoomMaxCapacity: 50,
    studyRoomCreationsPerDay: 30,
    chatMaxFileBytes: 50 * MB,
    chatDailyFileBytes: 1000 * MB,
    feedRequestsPerHour: 2400,
    registerPerIpPerHour: 60,
  },
};

export const PLAN_CATALOG_ORDER: PlanTier[] = ['FREE', 'PRO', 'PRO_PLUS', 'ELITE', 'ELITE_PLUS'];

export function isPlanTier(value: unknown): value is PlanTier {
  return value === 'FREE' || value === 'PRO' || value === 'PRO_PLUS' || value === 'ELITE' || value === 'ELITE_PLUS';
}

export function isPaidTier(value: unknown): value is PaidTier {
  return value === 'PRO' || value === 'PRO_PLUS' || value === 'ELITE' || value === 'ELITE_PLUS';
}

export function isFamilyPlanTier(tier: EffectiveTier): boolean {
  return tier === 'PRO_PLUS' || tier === 'ELITE_PLUS';
}

/** Maps a family plan tier to the individual benefit tier inherited by family members. */
export function inheritedMemberBenefitTier(ownerTier: EffectiveTier): EffectiveTier {
  if (ownerTier === 'ELITE_PLUS') return 'ELITE';
  if (ownerTier === 'PRO_PLUS') return 'PRO';
  return 'FREE';
}

export function pickHigherBenefitTier(a: EffectiveTier, b: EffectiveTier): EffectiveTier {
  return TIER_LIMITS[a].benefitRank >= TIER_LIMITS[b].benefitRank ? a : b;
}

export function getTierLimits(tier: EffectiveTier): TierLimits {
  return TIER_LIMITS[tier];
}
