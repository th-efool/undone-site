import React from 'react';
import type { GridMode } from '../core/types.js';
import type { ToolId, ToolStyle } from './tools.js';

export interface ToolbarProps {
  tool: ToolId;
  style: ToolStyle;
  gridMode: GridMode;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (tool: ToolId) => void;
  onStyleChange: (patch: Partial<ToolStyle>) => void;
  onGridModeChange: (mode: GridMode) => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitContent: () => void;
  onExportSvg: () => void;
}

const TOOLS: Array<{ id: ToolId; label: string; short: string }> = [
  { id: 'select', label: 'Select (V)', short: 'Sel' },
  { id: 'hand', label: 'Hand (H)', short: 'Pan' },
  { id: 'pen', label: 'Pen (P)', short: 'Pen' },
  { id: 'rect', label: 'Rectangle (R)', short: 'Rect' },
  { id: 'ellipse', label: 'Ellipse (E)', short: 'Oval' },
  { id: 'diamond', label: 'Diamond (D)', short: 'Dia' },
  { id: 'arrow', label: 'Arrow (A)', short: 'Arr' },
  { id: 'line', label: 'Line (L)', short: 'Line' },
  { id: 'text', label: 'Text (T)', short: 'Text' },
  { id: 'frame', label: 'Frame (F)', short: 'Frm' },
  { id: 'eraser', label: 'Eraser (X)', short: 'Ers' },
];

const COLORS = ['#e9ecef', '#38bdf8', '#4ade80', '#facc15', '#fb7185', '#c084fc'];
const GRID_ORDER: GridMode[] = ['dots', 'lines', 'none'];

const btnStyle = (active = false, disabled = false): React.CSSProperties => ({
  height: 28,
  padding: '0 8px',
  borderRadius: 6,
  border: active ? '1px solid #38bdf8' : '1px solid transparent',
  background: active ? 'rgba(56, 189, 248, 0.18)' : 'transparent',
  color: disabled ? '#475569' : active ? '#e0f2fe' : '#cbd5e1',
  fontSize: 12,
  fontWeight: 500,
  cursor: disabled ? 'default' : 'pointer',
});

export const Toolbar: React.FC<ToolbarProps> = React.memo(function Toolbar({
  tool,
  style,
  gridMode,
  zoom,
  canUndo,
  canRedo,
  onSelectTool,
  onStyleChange,
  onGridModeChange,
  onUndo,
  onRedo,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitContent,
  onExportSvg,
}) {
  const nextGrid = () => {
    const idx = GRID_ORDER.indexOf(gridMode);
    onGridModeChange(GRID_ORDER[(idx + 1) % GRID_ORDER.length]!);
  };

  return (
    <div
      data-canvas-toolbar="true"
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        left: '50%',
        bottom: 16,
        transform: 'translateX(-50%)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 4,
        maxWidth: 'calc(100% - 24px)',
        padding: '6px 10px',
        borderRadius: 12,
        background: 'rgba(15, 23, 42, 0.92)',
        border: '1px solid rgba(148, 163, 184, 0.2)',
        backdropFilter: 'blur(8px)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
        zIndex: 10,
      }}
    >
      {TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-label={t.label}
          aria-pressed={tool === t.id}
          onClick={() => onSelectTool(t.id)}
          style={btnStyle(tool === t.id)}
        >
          {t.short}
        </button>
      ))}

      <div style={{ width: 1, height: 18, background: 'rgba(148,163,184,0.2)', margin: '0 2px' }} />

      {COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`Stroke color ${color}`}
          aria-pressed={style.strokeColor === color}
          onClick={() => onStyleChange({ strokeColor: color })}
          style={{
            width: 18,
            height: 18,
            borderRadius: '50%',
            border: style.strokeColor === color ? '2px solid #fff' : '1px solid rgba(255,255,255,0.25)',
            background: color,
            cursor: 'pointer',
            padding: 0,
          }}
        />
      ))}

      <button
        type="button"
        aria-label="Toggle sketch mode"
        onClick={() => onStyleChange({ sketch: (style.sketch + 1) % 3 })}
        style={btnStyle(style.sketch > 0)}
      >
        {style.sketch === 0 ? 'Crisp' : style.sketch === 1 ? 'Sketch' : 'Rough'}
      </button>

      <button
        type="button"
        aria-label="Cycle grid mode"
        onClick={nextGrid}
        style={btnStyle(gridMode !== 'none')}
      >
        Grid: {gridMode}
      </button>

      <div style={{ width: 1, height: 18, background: 'rgba(148,163,184,0.2)', margin: '0 2px' }} />

      <button type="button" aria-label="Undo" disabled={!canUndo} onClick={onUndo} style={btnStyle(false, !canUndo)}>
        Undo
      </button>
      <button type="button" aria-label="Redo" disabled={!canRedo} onClick={onRedo} style={btnStyle(false, !canRedo)}>
        Redo
      </button>

      <button type="button" aria-label="Zoom out" onClick={onZoomOut} style={btnStyle()}>
        -
      </button>
      <button type="button" aria-label="Reset zoom" onClick={onResetZoom} style={btnStyle()}>
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" aria-label="Zoom in" onClick={onZoomIn} style={btnStyle()}>
        +
      </button>
      <button type="button" aria-label="Fit to content" onClick={onFitContent} style={btnStyle()}>
        Fit
      </button>
      <button type="button" aria-label="Export SVG" onClick={onExportSvg} style={btnStyle()}>
        SVG
      </button>
    </div>
  );
});
