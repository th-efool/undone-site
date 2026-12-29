/** What each tool needs the key to open. `ask_owner_to_confirm` is checked again for each kind. */
export declare const LIVE_COHORT_NEEDS: Readonly<Record<string, 'look' | 'edit' | 'people'>>;
export declare const LIVE_COHORT_TOOLS: {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
    } & {
        properties: {};
    };
    annotations: {
        title: string;
    };
}[];
/** What a key may do decides what it is shown. Taking back needs whatever the change itself needed. */
export declare const liveCohortToolsFor: (can: readonly string[]) => {
    name: string;
    title: string;
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
    } & {
        properties: {};
    };
    annotations: {
        title: string;
    };
}[];
export declare const LIVE_COHORT_INSTRUCTIONS: string;
export declare const LIVE_COHORT_PROMPTS: {
    name: string;
    description: string;
    text: string;
}[];
