import { type CanvasDoc, type Op } from '@undone/canvas/core';
export interface MindmapBranchInput {
    title: string;
    color?: string;
    children?: string[];
}
export interface FlowchartNodeInput {
    key: string;
    label: string;
    kind?: 'rect' | 'ellipse' | 'diamond';
    color?: string;
}
export interface FlowchartEdgeInput {
    from: string;
    to: string;
    label?: string;
}
export type ComposeLayoutSpec = {
    layout: 'mindmap';
    centerTitle: string;
    branches: MindmapBranchInput[];
} | {
    layout: 'flowchart';
    title?: string;
    nodes: FlowchartNodeInput[];
    edges: FlowchartEdgeInput[];
} | {
    layout: 'flashcard_deck';
    title?: string;
    cards: Array<{
        front: string;
        back: string;
        mastery?: 'new' | 'learning' | 'mastered';
    }>;
} | {
    layout: 'study_board';
    title: string;
    markdown: string;
    tasks: Array<{
        title: string;
        items: string[];
    }>;
} | {
    layout: 'auto_tidy_grid';
    columns?: number;
    gap?: number;
};
export declare function compileSpatialLayout(doc: CanvasDoc, spec: ComposeLayoutSpec): {
    ops: Op[];
    createdIds: string[];
};
