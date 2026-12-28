import React, { useId } from 'react';
import type { Page } from '../core/types.js';
import type { Camera } from './camera.js';

export interface GridLayerProps {
  page: Page;
  camera: Camera;
}

export const GridLayer: React.FC<GridLayerProps> = React.memo(function GridLayer({ page, camera }) {
  const patternId = useId();
  const { mode, size } = page.grid;
  if (mode === 'none' || size <= 0) return null;

  let step = size * camera.zoom;
  while (step < 12) step *= 2;
  while (step > 96) step /= 2;

  const offsetX = ((camera.x % step) + step) % step;
  const offsetY = ((camera.y % step) + step) % step;

  return (
    <svg
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    >
      <defs>
        <pattern
          id={patternId}
          width={step}
          height={step}
          patternUnits="userSpaceOnUse"
          x={offsetX}
          y={offsetY}
        >
          {mode === 'dots' ? (
            <circle cx={1} cy={1} r={1.1} fill="rgba(255,255,255,0.14)" />
          ) : (
            <path
              d={`M ${step} 0 L 0 0 0 ${step}`}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={1}
            />
          )}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
});
