import type { PublicationRequest } from '@/src/modules/cohort-builder/shared/cohort-creation/jobs';
import type { GeneratedGuideRequest } from '@/src/modules/cohort-builder/shared/cohort-creation/jobs';
import type { PublicationCheckpoint } from '@/src/modules/cohort-builder/shared/cohort-creation/publication';
import type { RefinementRequest, RefinementResult } from '@/src/modules/cohort-builder/shared/cohort-creation/jobs';
import type { BuildingCheckpoint } from '@/src/modules/cohort-builder/shared/cohort-creation/build';
import type { BuildingRequest } from '@/src/modules/cohort-builder/shared/cohort-creation/jobs';
import type { AnalysisCheckpoint } from '@/src/modules/cohort-builder/shared/cohort-creation/analysis';
import type { AnalysisRequest } from '@/src/modules/cohort-builder/shared/cohort-creation/jobs';
import type { CreationSnapshot, RecommendationRequest, RecommendationResult } from '@/src/modules/cohort-builder/shared/cohort-creation/contracts';
import type { CreationEvent } from '@/src/modules/cohort-builder/shared/cohort-creation/flow';
import type { CreationEventEnvelope, CreationJobSummary } from '@/src/modules/cohort-builder/shared/cohort-creation/durable';
import type { TextAcquisitionRequest, WebAcquisitionRequest, PdfAcquisitionRequest, YoutubeInspectionRequest, YoutubeObservationRequest, GithubAcquisitionRequest } from '@/src/modules/cohort-builder/shared/cohort-creation/jobs';
import type { RetainedGithubCheckpoint, GithubMaterialManifest } from '@/src/modules/cohort-builder/shared/cohort-creation/github';
import type { RetainedYoutubeMetadata, YoutubeObservationCheckpoint, YoutubeMaterialManifest } from '@/src/modules/cohort-builder/shared/cohort-creation/youtube';
import type { RetainedWebCheckpoint, WebMaterialManifest } from '@/src/modules/cohort-builder/shared/cohort-creation/web';
import type { MaterialManifest } from '@/src/modules/cohort-builder/shared/cohort-creation/materials';
import type { NotionAcquisitionRequest } from '@/src/modules/cohort-builder/shared/cohort-creation/jobs';
import type { DiscoveryRequest } from './discovery.service';
import type { DiscoveryCheckpoint, DiscoveryResult } from '@/src/modules/cohort-builder/shared/cohort-creation/discovery';
import type { RetainedNotionCheckpoint, NotionMaterialManifest } from '@/src/modules/cohort-builder/shared/cohort-creation/notion';
import type { UnderstandingRequest } from '@/src/modules/cohort-builder/shared/cohort-creation/jobs';
import type { UnderstandingCheckpoint } from '@/src/modules/cohort-builder/shared/cohort-creation/processing';
import type { ChunkingCheckpoint } from '@/src/modules/cohort-builder/shared/cohort-creation/processing';
import type { ChunkingRequest } from '@/src/modules/cohort-builder/shared/cohort-creation/jobs';

export class JobBudgetExceeded extends Error {}
export class LeaseLost extends Error {}
type JobBase = Omit<CreationJobSummary, 'kind'> & {
  draftId: string; ownerId: string; inputFingerprint: string;
  leaseToken: string; deadlineAt: Date;
};
export type ClaimedRecommendationJob = JobBase & { kind: 'recommendations'; input: RecommendationRequest; checkpoint: RecommendationResult | null };
export type ClaimedTextJob = JobBase & { kind: 'acquire_text'; input: TextAcquisitionRequest; checkpoint: MaterialManifest | null };
export type ClaimedGuideJob = JobBase & { kind: 'author_guide'; input: GeneratedGuideRequest; checkpoint: MaterialManifest | null };
export type ClaimedWebJob = JobBase & { kind: 'acquire_web'; input: WebAcquisitionRequest; checkpoint: RetainedWebCheckpoint | WebMaterialManifest | null };
export type ClaimedPdfJob = JobBase & { kind: 'acquire_pdf'; input: PdfAcquisitionRequest; checkpoint: MaterialManifest | null };
export type ClaimedYoutubeInspectionJob = JobBase & { kind: 'inspect_youtube'; input: YoutubeInspectionRequest; checkpoint: RetainedYoutubeMetadata | null };
export type ClaimedYoutubeObservationJob = JobBase & { kind: 'observe_youtube'; input: YoutubeObservationRequest; checkpoint: YoutubeObservationCheckpoint | YoutubeMaterialManifest | null };
export type ClaimedGithubJob = JobBase & { kind: 'acquire_github'; input: GithubAcquisitionRequest; checkpoint: RetainedGithubCheckpoint | GithubMaterialManifest | null };
export type ClaimedNotionJob = JobBase & { kind: 'acquire_notion'; input: NotionAcquisitionRequest; checkpoint: RetainedNotionCheckpoint | NotionMaterialManifest | null };
export type ClaimedDiscoveryJob = JobBase & { kind: 'discover_material'; input: DiscoveryRequest; checkpoint: DiscoveryCheckpoint | DiscoveryResult | null };
export type ClaimedUnderstandingJob = JobBase & { kind: 'understand_material'; input: UnderstandingRequest; checkpoint: UnderstandingCheckpoint | null };
export type ClaimedPublicationJob = JobBase & { kind: 'finalize_creation'; input: PublicationRequest; checkpoint: PublicationCheckpoint | null };
export type ClaimedRefinementJob = JobBase & { kind: 'refine_curriculum'; input: RefinementRequest; checkpoint: RefinementResult | null };
export type ClaimedBuildingJob = JobBase & { kind: 'build_curriculum'; input: BuildingRequest; checkpoint: BuildingCheckpoint | null };
export type ClaimedAnalysisJob = JobBase & { kind: 'analyze_material'; input: AnalysisRequest; checkpoint: AnalysisCheckpoint | null };
export type ClaimedChunkingJob = JobBase & { kind: 'chunk_material'; input: ChunkingRequest; checkpoint: ChunkingCheckpoint | null };
export type ClaimedCreationJob = ClaimedGuideJob | ClaimedRecommendationJob | ClaimedTextJob | ClaimedWebJob | ClaimedPdfJob | ClaimedYoutubeInspectionJob | ClaimedYoutubeObservationJob | ClaimedGithubJob | ClaimedNotionJob | ClaimedDiscoveryJob | ClaimedUnderstandingJob | ClaimedChunkingJob | ClaimedAnalysisJob | ClaimedBuildingJob | ClaimedRefinementJob | ClaimedPublicationJob;
export type CreationCheckpoint = RecommendationResult | MaterialManifest | RetainedWebCheckpoint | WebMaterialManifest | RetainedYoutubeMetadata | YoutubeObservationCheckpoint | YoutubeMaterialManifest | RetainedGithubCheckpoint | GithubMaterialManifest | RetainedNotionCheckpoint | NotionMaterialManifest | DiscoveryCheckpoint | DiscoveryResult | UnderstandingCheckpoint | ChunkingCheckpoint | AnalysisCheckpoint | BuildingCheckpoint | RefinementResult | PublicationCheckpoint;
export interface CreationJobRepository {
  enqueue(owner: string, previous: CreationSnapshot, next: CreationSnapshot): Promise<CreationSnapshot | null>;
  cancel(owner: string, previous: CreationSnapshot, next: CreationSnapshot): Promise<boolean>;
  claim(worker: string, shortOperation?: { ownerId: string; draftId: string; requestId: string; kind?: 'recommendations' | 'inspect_youtube' | 'any' }): Promise<ClaimedCreationJob | null>;
  heartbeat(job: ClaimedCreationJob): Promise<boolean>;
  reserveModelCall(job: ClaimedCreationJob, unitId?: string): Promise<void | (() => Promise<void>)>;
  checkpoint(job: ClaimedCreationJob, result: CreationCheckpoint): Promise<boolean>;
  retry(job: ClaimedCreationJob, delayMs: number): Promise<boolean>;
  finish(job: ClaimedCreationJob, event: CreationEvent): Promise<boolean>;
  release(job: ClaimedCreationJob): Promise<void>;
}
export interface CreationEventPage {
  snapshot: CreationSnapshot; cursor: number; events: CreationEventEnvelope[];
  jobs: CreationJobSummary[]; reset: boolean;
}
export interface CreationEventRepository {
  read(owner: string, draftId: string, after: number): Promise<CreationEventPage | null>;
}
