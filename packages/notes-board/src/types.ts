export type SerializedScene = string;

export type CanvasDocument = {
  noteId: string;
  scene: SerializedScene;
  schemaVersion: number;
  savedAt: string;
};

export type GridSettingsConfig = Record<string, unknown>;

export type CanvasSceneData = {
  doc?: Record<string, unknown>;
  elements: readonly unknown[];
  appState: {
    viewBackgroundColor: string;
    theme?: 'light' | 'dark';
    gridSize?: number | null;
    [key: string]: unknown;
  };
  files: Record<string, unknown>;
};

export type CanvasStatus = 'idle' | 'loading' | 'saving' | 'saved' | 'error';

export type CanvasState = {
  status: CanvasStatus;
  lastSavedAt: string | null;
  isDirty: boolean;
  errorMessage: string | null;
};

export const MAX_IMAGE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per media file
