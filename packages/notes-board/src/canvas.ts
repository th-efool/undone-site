export { NotesCanvas } from './NotesCanvas/NotesCanvas';
export { UNDONE_BLOCK_REGISTRY, undoneBlockRenderer } from './NotesCanvas/undoneBlocks';
export {
  LEARNING_BLOCKS,
  flashcardBlock,
  chunkBlock,
  miniKanbanBlock,
  backlinkBlock,
  extractFlashcards,
  extractBacklinks,
  chunkDeepLink,
  type FlashcardBlockProps,
  type FlashcardMastery,
  type ChunkBlockProps,
  type MiniKanbanBlockProps,
  type BacklinkBlockProps,
  type ExtractedFlashcard,
  type ExtractedBacklink,
} from './NotesCanvas/learningBlocks';
export {
  extractSelectionContext,
  buildSynthesisOps,
  type SelectionContext,
  type AiSynthesisPayload,
} from './NotesCanvas/aiSynthesis';
export type { PageLink, FindablePage } from './NotesTiles/NotesTiles';
export type { PagePerson, PageTask } from './NotesTiles/engine';
export { sceneToCanvasDoc, canvasDocToScene, patchScene, type ScenePatch } from './NotesCanvas/sceneBridge';
export type { CanvasSceneData, CanvasState, CanvasDocument, CanvasStatus, GridSettingsConfig } from './types';
export * from './surfaces';
