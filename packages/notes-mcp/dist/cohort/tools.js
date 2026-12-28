export const COHORT_MCP_CONSTRAINTS_SUMMARY = {
    dimensions12D: [
        'cognitive_load',
        'practicality_actionability',
        'visual_dependence',
        'scaffolding_guidance',
        'linearity_dependency',
        'novelty_divergence',
        'abstraction_depth',
        'pacing_density',
        'rigor_formality',
        'interactivity_agency',
        'breadth_scope',
        'emotional_energy',
    ],
    ranges: {
        dimensionScore: '0.0 to 1.0',
        rating: '0.0 to 5.0',
        importanceWeight: '0.0 to 1.0',
        estimatedMinutes: '1 to 240',
        dailyMinutes: '1 to 1440',
    },
    caps: {
        maxSourcesPerWorkspace: 100,
        maxChunksPerScoreBatch: 100,
        maxLessonsPerBatchUpdate: 50,
        maxCategories: 12,
        maxLearningOutcomes: 20,
        maxRequirements: 20,
    },
    rules: [
        'Raw chunk text, offsets, and checksums are immutable; overrides live in chunkMetrics and lesson.metrics.',
        'Pinned lessons cannot be removed while pinned.',
        'All lesson sourceChunkIds must reference existing workspace chunks.',
        'Final Go live / publish remains human-initiated in the Undone web UI.',
    ],
};
export const COHORT_MCP_TOOLS = [
    {
        name: 'list_cohort_workspaces',
        description: 'List your Cohort Creation workspaces with title, intent, step, source/chunk/lesson counts, and release status.',
        inputSchema: {
            type: 'object',
            properties: {
                status: { type: 'string', enum: ['active', 'all'], default: 'active' },
                limit: { type: 'number', minimum: 1, maximum: 50, default: 20 },
            },
        },
    },
    {
        name: 'create_cohort_workspace',
        description: 'Create a new Cohort Creation workspace with intent, optional title/description/audience/dailyMinutes, and optional text sources.',
        inputSchema: {
            type: 'object',
            required: ['intent'],
            properties: {
                intent: { type: 'string', minLength: 1, maxLength: 4000 },
                title: { type: 'string', minLength: 1, maxLength: 300 },
                description: { type: 'string', maxLength: 4000 },
                audience: { type: 'string', maxLength: 500 },
                dailyMinutes: { type: 'number', minimum: 1, maximum: 1440 },
                textSources: {
                    type: 'array',
                    maxItems: 10,
                    items: {
                        type: 'object',
                        required: ['label', 'text'],
                        properties: {
                            label: { type: 'string', minLength: 1, maxLength: 300 },
                            text: { type: 'string', minLength: 1, maxLength: 200000 },
                        },
                    },
                },
            },
        },
    },
    {
        name: 'get_cohort_workspace',
        description: 'Read full Cohort Creation workspace settings, presentation, SEO, lessons, sources, readiness checks, aggregate 12D channel scores, and guardrails.',
        inputSchema: {
            type: 'object',
            required: ['workspaceId'],
            properties: {
                workspaceId: { type: 'string' },
            },
        },
    },
    {
        name: 'inspect_cohort_chunks_and_metrics',
        description: 'Inspect chunks with effective 12D pedagogical vectors, feed channel scores, time-of-day scores, ratings, notes, and summaries.',
        inputSchema: {
            type: 'object',
            required: ['workspaceId'],
            properties: {
                workspaceId: { type: 'string' },
                lessonId: { type: 'string' },
                sourceId: { type: 'string' },
                offset: { type: 'number', minimum: 0, default: 0 },
                limit: { type: 'number', minimum: 1, maximum: 50, default: 20 },
                includeText: { type: 'boolean', default: true },
            },
        },
    },
    {
        name: 'update_cohort_settings',
        description: 'Edit cohort title, subtitle, description, coverImage, difficulty, primaryTopic, language, categories, learningOutcomes, requirements, seasonTitles, intent, audience, dailyMinutes, or SEO.',
        inputSchema: {
            type: 'object',
            required: ['workspaceId'],
            properties: {
                workspaceId: { type: 'string' },
                expectedRevision: { type: 'number' },
                title: { type: 'string' },
                description: { type: 'string' },
                subtitle: { type: 'string' },
                coverImage: { type: ['string', 'null'] },
                difficulty: { type: ['string', 'null'], enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', null] },
                primaryTopic: { type: ['string', 'null'] },
                language: { type: ['string', 'null'] },
                categories: { type: 'array', items: { type: 'string' } },
                learningOutcomes: { type: 'array', items: { type: 'string' } },
                requirements: { type: 'array', items: { type: 'string' } },
                seasonTitles: { type: 'object' },
                intent: { type: 'string' },
                audience: { type: 'string' },
                dailyMinutes: { type: 'number', minimum: 1, maximum: 1440 },
                rebuildCurriculum: { type: 'boolean' },
                seo: { type: 'object' },
            },
        },
    },
    {
        name: 'manage_cohort_sources',
        description: 'Add, edit, or remove cohort sources (text, web, youtube, github) or trigger deterministic curriculum build.',
        inputSchema: {
            type: 'object',
            required: ['workspaceId', 'action'],
            properties: {
                workspaceId: { type: 'string' },
                expectedRevision: { type: 'number' },
                action: { type: 'string', enum: ['add_text', 'edit_text', 'add_web', 'add_youtube', 'add_github', 'remove', 'run_deterministic_build'] },
                sourceId: { type: 'string' },
                label: { type: 'string' },
                text: { type: 'string' },
                url: { type: 'string' },
                repoUrl: { type: 'string' },
                ref: { type: 'string' },
                paths: { type: 'array', items: { type: 'string' } },
            },
        },
    },
    {
        name: 'curate_cohort_lessons',
        description: 'Add, update, batch-update (including 12D metrics, rating, difficultyScore, estimatedMinutes, sourceChunkIds), pin/unpin, reorder, or remove unpinned lessons.',
        inputSchema: {
            type: 'object',
            required: ['workspaceId', 'action'],
            properties: {
                workspaceId: { type: 'string' },
                expectedRevision: { type: 'number' },
                action: { type: 'string', enum: ['add', 'update', 'batch_update', 'remove', 'reorder', 'pin'] },
                lessonId: { type: 'string' },
                title: { type: 'string' },
                objective: { type: 'string' },
                sourceChunkIds: { type: 'array', items: { type: 'string' } },
                metrics: { type: ['object', 'null'] },
                pinned: { type: 'boolean' },
                lessonIds: { type: 'array', items: { type: 'string' } },
                updates: { type: 'array', items: { type: 'object' } },
            },
        },
    },
    {
        name: 'score_cohort_chunks',
        description: 'Edit 12D pedagogical metrics (0..1), quality ratings (0..5), importanceWeight (0..1), isStrictlyLinear, isKeyConcept, customTitle, note, summary, and question across up to 100 chunks.',
        inputSchema: {
            type: 'object',
            required: ['workspaceId', 'updates'],
            properties: {
                workspaceId: { type: 'string' },
                expectedRevision: { type: 'number' },
                updates: {
                    type: 'array',
                    minItems: 1,
                    maxItems: 100,
                    items: {
                        type: 'object',
                        required: ['chunkId'],
                        properties: {
                            chunkId: { type: 'string' },
                            dimensions: { type: 'object' },
                            rating: { type: ['number', 'null'], minimum: 0, maximum: 5 },
                            importanceWeight: { type: ['number', 'null'], minimum: 0, maximum: 1 },
                            isStrictlyLinear: { type: ['boolean', 'null'] },
                            isKeyConcept: { type: ['boolean', 'null'] },
                            customTitle: { type: ['string', 'null'] },
                            note: { type: ['string', 'null'] },
                            summary: { type: 'string' },
                            question: { type: 'string' },
                            reset: { type: 'boolean' },
                        },
                    },
                },
            },
        },
    },
    {
        name: 'validate_cohort_readiness',
        description: 'Validate cohort readiness for private_activation or public_publish and optionally prepare_release (human Go live confirmation remains in the UI).',
        inputSchema: {
            type: 'object',
            required: ['workspaceId'],
            properties: {
                workspaceId: { type: 'string' },
                mode: { type: 'string', enum: ['private_activation', 'public_publish'], default: 'private_activation' },
                prepareIfReady: { type: 'boolean', default: false },
            },
        },
    },
];
export const COHORT_TOOL_NAMES = new Set(COHORT_MCP_TOOLS.map((t) => t.name));
export const COHORT_MCP_PROMPTS = [
    {
        name: 'polish-cohort-curriculum',
        description: 'Inspect a cohort workspace, fill missing descriptions, learning outcomes, difficulty, SEO, and sharpen lesson titles/objectives.',
    },
    {
        name: 'tune-cohort-12d-feed-metrics',
        description: 'Audit chunks with inspect_cohort_chunks_and_metrics and calibrate 12D pedagogical dimensions, quality ratings, and key concepts using score_cohort_chunks.',
    },
    {
        name: 'audit-cohort-readiness',
        description: 'Run validate_cohort_readiness, resolve missing fields or orphaned evidence within constraints, and prepare the cohort for launch.',
    },
];
