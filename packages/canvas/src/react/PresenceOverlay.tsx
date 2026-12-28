import React from 'react';
import { boundsOf } from '../core/geometry.js';
import type { CanvasDoc, Id, Vec } from '../core/types.js';
import { worldToScreen, type Camera } from './camera.js';

export interface PeerCursor {
  peerId: string;
  name: string;
  color: string;
  cursor: Vec | null;
  selection?: readonly Id[];
}

export interface PresenceOverlayProps {
  doc: CanvasDoc;
  camera: Camera;
  peers: readonly PeerCursor[];
}

export const PresenceOverlay: React.FC<PresenceOverlayProps> = React.memo(function PresenceOverlay({
  doc,
  camera,
  peers,
}) {
  if (peers.length === 0) return null;

  return (
    <div
      data-canvas-presence="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 8,
      }}
    >
      {peers.map((peer) => {
        const cursorScreen = peer.cursor ? worldToScreen(peer.cursor, camera) : null;
        return (
          <React.Fragment key={peer.peerId}>
            {(peer.selection ?? []).map((id) => {
              const obj = doc.objects[id];
              if (!obj) return null;
              const b = boundsOf(obj);
              return (
                <div
                  key={`${peer.peerId}-${id}`}
                  style={{
                    position: 'absolute',
                    left: b.x * camera.zoom + camera.x,
                    top: b.y * camera.zoom + camera.y,
                    width: Math.max(2, b.w * camera.zoom),
                    height: Math.max(2, b.h * camera.zoom),
                    border: `1.5px dashed ${peer.color}`,
                    borderRadius: 4,
                    boxSizing: 'border-box',
                  }}
                />
              );
            })}

            {cursorScreen && (
              <div
                data-peer-cursor={peer.peerId}
                style={{
                  position: 'absolute',
                  left: cursorScreen.x,
                  top: cursorScreen.y,
                  transform: 'translate(-2px, -2px)',
                }}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M2 2L14 7L8 9L6 14L2 2Z"
                    fill={peer.color}
                    stroke="#0f172a"
                    strokeWidth="1.2"
                  />
                </svg>
                <div
                  style={{
                    marginLeft: 12,
                    marginTop: -4,
                    padding: '2px 6px',
                    borderRadius: 6,
                    background: peer.color,
                    color: '#0f172a',
                    fontSize: 11,
                    fontWeight: 600,
                    fontFamily: 'system-ui, sans-serif',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {peer.name}
                </div>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
});
