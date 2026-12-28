export declare const COHORT_MCP_CONSTRAINTS_SUMMARY: {
    readonly dimensions12D: readonly ["cognitive_load", "practicality_actionability", "visual_dependence", "scaffolding_guidance", "linearity_dependency", "novelty_divergence", "abstraction_depth", "pacing_density", "rigor_formality", "interactivity_agency", "breadth_scope", "emotional_energy"];
    readonly ranges: {
        readonly dimensionScore: "0.0 to 1.0";
        readonly rating: "0.0 to 5.0";
        readonly importanceWeight: "0.0 to 1.0";
        readonly estimatedMinutes: "1 to 240";
        readonly dailyMinutes: "1 to 1440";
    };
    readonly caps: {
        readonly maxSourcesPerWorkspace: 100;
        readonly maxChunksPerScoreBatch: 100;
        readonly maxLessonsPerBatchUpdate: 50;
        readonly maxCategories: 12;
        readonly maxLearningOutcomes: 20;
        readonly maxRequirements: 20;
    };
    readonly rules: readonly ["Raw chunk text, offsets, and checksums are immutable; overrides live in chunkMetrics and lesson.metrics.", "Pinned lessons cannot be removed while pinned.", "All lesson sourceChunkIds must reference existing workspace chunks.", "Final Go live / publish remains human-initiated in the Undone web UI."];
};
export declare const COHORT_MCP_TOOLS: readonly [{
    readonly name: "list_cohort_workspaces";
    readonly description: "List your Cohort Creation workspaces with title, intent, step, source/chunk/lesson counts, and release status.";
    readonly inputSchema: {
        readonly type: "object";
        readonly properties: {
            readonly status: {
                readonly type: "string";
                readonly enum: readonly ["active", "all"];
                readonly default: "active";
            };
            readonly limit: {
                readonly type: "number";
                readonly minimum: 1;
                readonly maximum: 50;
                readonly default: 20;
            };
        };
    };
}, {
    readonly name: "create_cohort_workspace";
    readonly description: "Create a new Cohort Creation workspace with intent, optional title/description/audience/dailyMinutes, and optional text sources.";
    readonly inputSchema: {
        readonly type: "object";
        readonly required: readonly ["intent"];
        readonly properties: {
            readonly intent: {
                readonly type: "string";
                readonly minLength: 1;
                readonly maxLength: 4000;
            };
            readonly title: {
                readonly type: "string";
                readonly minLength: 1;
                readonly maxLength: 300;
            };
            readonly description: {
                readonly type: "string";
                readonly maxLength: 4000;
            };
            readonly audience: {
                readonly type: "string";
                readonly maxLength: 500;
            };
            readonly dailyMinutes: {
                readonly type: "number";
                readonly minimum: 1;
                readonly maximum: 1440;
            };
            readonly textSources: {
                readonly type: "array";
                readonly maxItems: 10;
                readonly items: {
                    readonly type: "object";
                    readonly required: readonly ["label", "text"];
                    readonly properties: {
                        readonly label: {
                            readonly type: "string";
                            readonly minLength: 1;
                            readonly maxLength: 300;
                        };
                        readonly text: {
                            readonly type: "string";
                            readonly minLength: 1;
                            readonly maxLength: 200000;
                        };
                    };
                };
            };
        };
    };
}, {
    readonly name: "get_cohort_workspace";
    readonly description: "Read full Cohort Creation workspace settings, presentation, SEO, lessons, sources, readiness checks, aggregate 12D channel scores, and guardrails.";
    readonly inputSchema: {
        readonly type: "object";
        readonly required: readonly ["workspaceId"];
        readonly properties: {
            readonly workspaceId: {
                readonly type: "string";
            };
        };
    };
}, {
    readonly name: "inspect_cohort_chunks_and_metrics";
    readonly description: "Inspect chunks with effective 12D pedagogical vectors, feed channel scores, time-of-day scores, ratings, notes, and summaries.";
    readonly inputSchema: {
        readonly type: "object";
        readonly required: readonly ["workspaceId"];
        readonly properties: {
            readonly workspaceId: {
                readonly type: "string";
            };
            readonly lessonId: {
                readonly type: "string";
            };
            readonly sourceId: {
                readonly type: "string";
            };
            readonly offset: {
                readonly type: "number";
                readonly minimum: 0;
                readonly default: 0;
            };
            readonly limit: {
                readonly type: "number";
                readonly minimum: 1;
                readonly maximum: 50;
                readonly default: 20;
            };
            readonly includeText: {
                readonly type: "boolean";
                readonly default: true;
            };
        };
    };
}, {
    readonly name: "update_cohort_settings";
    readonly description: "Edit cohort title, subtitle, description, coverImage, difficulty, primaryTopic, language, categories, learningOutcomes, requirements, seasonTitles, intent, audience, dailyMinutes, or SEO.";
    readonly inputSchema: {
        readonly type: "object";
        readonly required: readonly ["workspaceId"];
        readonly properties: {
            readonly workspaceId: {
                readonly type: "string";
            };
            readonly expectedRevision: {
                readonly type: "number";
            };
            readonly title: {
                readonly type: "string";
            };
            readonly description: {
                readonly type: "string";
            };
            readonly subtitle: {
                readonly type: "string";
            };
            readonly coverImage: {
                readonly type: readonly ["string", "null"];
            };
            readonly difficulty: {
                readonly type: readonly ["string", "null"];
                readonly enum: readonly ["BEGINNER", "INTERMEDIATE", "ADVANCED", null];
            };
            readonly primaryTopic: {
                readonly type: readonly ["string", "null"];
            };
            readonly language: {
                readonly type: readonly ["string", "null"];
            };
            readonly categories: {
                readonly type: "array";
                readonly items: {
                    readonly type: "string";
                };
            };
            readonly learningOutcomes: {
                readonly type: "array";
                readonly items: {
                    readonly type: "string";
                };
            };
            readonly requirements: {
                readonly type: "array";
                readonly items: {
                    readonly type: "string";
                };
            };
            readonly seasonTitles: {
                readonly type: "object";
            };
            readonly intent: {
                readonly type: "string";
            };
            readonly audience: {
                readonly type: "string";
            };
            readonly dailyMinutes: {
                readonly type: "number";
                readonly minimum: 1;
                readonly maximum: 1440;
            };
            readonly rebuildCurriculum: {
                readonly type: "boolean";
            };
            readonly seo: {
                readonly type: "object";
            };
        };
    };
}, {
    readonly name: "manage_cohort_sources";
    readonly description: "Add, edit, or remove cohort sources (text, web, youtube, github) or trigger deterministic curriculum build.";
    readonly inputSchema: {
        readonly type: "object";
        readonly required: readonly ["workspaceId", "action"];
        readonly properties: {
            readonly workspaceId: {
                readonly type: "string";
            };
            readonly expectedRevision: {
                readonly type: "number";
            };
            readonly action: {
                readonly type: "string";
                readonly enum: readonly ["add_text", "edit_text", "add_web", "add_youtube", "add_github", "remove", "run_deterministic_build"];
            };
            readonly sourceId: {
                readonly type: "string";
            };
            readonly label: {
                readonly type: "string";
            };
            readonly text: {
                readonly type: "string";
            };
            readonly url: {
                readonly type: "string";
            };
            readonly repoUrl: {
                readonly type: "string";
            };
            readonly ref: {
                readonly type: "string";
            };
            readonly paths: {
                readonly type: "array";
                readonly items: {
                    readonly type: "string";
                };
            };
        };
    };
}, {
    readonly name: "curate_cohort_lessons";
    readonly description: "Add, update, batch-update (including 12D metrics, rating, difficultyScore, estimatedMinutes, sourceChunkIds), pin/unpin, reorder, or remove unpinned lessons.";
    readonly inputSchema: {
        readonly type: "object";
        readonly required: readonly ["workspaceId", "action"];
        readonly properties: {
            readonly workspaceId: {
                readonly type: "string";
            };
            readonly expectedRevision: {
                readonly type: "number";
            };
            readonly action: {
                readonly type: "string";
                readonly enum: readonly ["add", "update", "batch_update", "remove", "reorder", "pin"];
            };
            readonly lessonId: {
                readonly type: "string";
            };
            readonly title: {
                readonly type: "string";
            };
            readonly objective: {
                readonly type: "string";
            };
            readonly sourceChunkIds: {
                readonly type: "array";
                readonly items: {
                    readonly type: "string";
                };
            };
            readonly metrics: {
                readonly type: readonly ["object", "null"];
            };
            readonly pinned: {
                readonly type: "boolean";
            };
            readonly lessonIds: {
                readonly type: "array";
                readonly items: {
                    readonly type: "string";
                };
            };
            readonly updates: {
                readonly type: "array";
                readonly items: {
                    readonly type: "object";
                };
            };
        };
    };
}, {
    readonly name: "score_cohort_chunks";
    readonly description: "Edit 12D pedagogical metrics (0..1), quality ratings (0..5), importanceWeight (0..1), isStrictlyLinear, isKeyConcept, customTitle, note, summary, and question across up to 100 chunks.";
    readonly inputSchema: {
        readonly type: "object";
        readonly required: readonly ["workspaceId", "updates"];
        readonly properties: {
            readonly workspaceId: {
                readonly type: "string";
            };
            readonly expectedRevision: {
                readonly type: "number";
            };
            readonly updates: {
                readonly type: "array";
                readonly minItems: 1;
                readonly maxItems: 100;
                readonly items: {
                    readonly type: "object";
                    readonly required: readonly ["chunkId"];
                    readonly properties: {
                        readonly chunkId: {
                            readonly type: "string";
                        };
                        readonly dimensions: {
                            readonly type: "object";
                        };
                        readonly rating: {
                            readonly type: readonly ["number", "null"];
                            readonly minimum: 0;
                            readonly maximum: 5;
                        };
                        readonly importanceWeight: {
                            readonly type: readonly ["number", "null"];
                            readonly minimum: 0;
                            readonly maximum: 1;
                        };
                        readonly isStrictlyLinear: {
                            readonly type: readonly ["boolean", "null"];
                        };
                        readonly isKeyConcept: {
                            readonly type: readonly ["boolean", "null"];
                        };
                        readonly customTitle: {
                            readonly type: readonly ["string", "null"];
                        };
                        readonly note: {
                            readonly type: readonly ["string", "null"];
                        };
                        readonly summary: {
                            readonly type: "string";
                        };
                        readonly question: {
                            readonly type: "string";
                        };
                        readonly reset: {
                            readonly type: "boolean";
                        };
                    };
                };
            };
        };
    };
}, {
    readonly name: "validate_cohort_readiness";
    readonly description: "Validate cohort readiness for private_activation or public_publish and optionally prepare_release (human Go live confirmation remains in the UI).";
    readonly inputSchema: {
        readonly type: "object";
        readonly required: readonly ["workspaceId"];
        readonly properties: {
            readonly workspaceId: {
                readonly type: "string";
            };
            readonly mode: {
                readonly type: "string";
                readonly enum: readonly ["private_activation", "public_publish"];
                readonly default: "private_activation";
            };
            readonly prepareIfReady: {
                readonly type: "boolean";
                readonly default: false;
            };
        };
    };
}];
export declare const COHORT_TOOL_NAMES: Set<string>;
export declare const COHORT_MCP_PROMPTS: readonly [{
    readonly name: "polish-cohort-curriculum";
    readonly description: "Inspect a cohort workspace, fill missing descriptions, learning outcomes, difficulty, SEO, and sharpen lesson titles/objectives.";
}, {
    readonly name: "tune-cohort-12d-feed-metrics";
    readonly description: "Audit chunks with inspect_cohort_chunks_and_metrics and calibrate 12D pedagogical dimensions, quality ratings, and key concepts using score_cohort_chunks.";
}, {
    readonly name: "audit-cohort-readiness";
    readonly description: "Run validate_cohort_readiness, resolve missing fields or orphaned evidence within constraints, and prepare the cohort for launch.";
}];
