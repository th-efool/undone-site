/**
 * 2D camera math for the infinite canvas.
 * Screen point = world point * zoom + (camera.x, camera.y).
 */
import type { Box, Vec } from '../core/types.js';

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export const DEFAULT_CAMERA: Camera = { x: 0, y: 0, zoom: 1 };
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function worldToScreen(pt: Vec, cam: Camera): Vec {
  return {
    x: pt.x * cam.zoom + cam.x,
    y: pt.y * cam.zoom + cam.y,
  };
}

export function screenToWorld(pt: Vec, cam: Camera): Vec {
  return {
    x: (pt.x - cam.x) / cam.zoom,
    y: (pt.y - cam.y) / cam.zoom,
  };
}

export function viewportBox(viewport: { w: number; h: number }, cam: Camera): Box {
  const topLeft = screenToWorld({ x: 0, y: 0 }, cam);
  return {
    x: topLeft.x,
    y: topLeft.y,
    w: viewport.w / cam.zoom,
    h: viewport.h / cam.zoom,
  };
}

export function panCamera(cam: Camera, dxScreen: number, dyScreen: number): Camera {
  return {
    x: cam.x + dxScreen,
    y: cam.y + dyScreen,
    zoom: cam.zoom,
  };
}

export function zoomAtPoint(
  cam: Camera,
  screenPt: Vec,
  nextZoom: number,
  limits: { min?: number; max?: number } = {},
): Camera {
  const min = limits.min ?? MIN_ZOOM;
  const max = limits.max ?? MAX_ZOOM;
  const zoom = clamp(nextZoom, min, max);
  if (zoom === cam.zoom) return cam;
  const world = screenToWorld(screenPt, cam);
  return {
    x: screenPt.x - world.x * zoom,
    y: screenPt.y - world.y * zoom,
    zoom,
  };
}

export function fitBounds(
  bounds: Box | null,
  viewport: { w: number; h: number },
  padding = 48,
  maxZoom = 1.5,
): Camera {
  if (!bounds || viewport.w <= 0 || viewport.h <= 0) return DEFAULT_CAMERA;
  const availW = Math.max(1, viewport.w - padding * 2);
  const availH = Math.max(1, viewport.h - padding * 2);
  const contentW = Math.max(1, bounds.w);
  const contentH = Math.max(1, bounds.h);
  const zoom = clamp(Math.min(availW / contentW, availH / contentH), MIN_ZOOM, maxZoom);
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  return {
    x: viewport.w / 2 - cx * zoom,
    y: viewport.h / 2 - cy * zoom,
    zoom,
  };
}

export function pinchZoom(
  cam: Camera,
  prevA: Vec,
  prevB: Vec,
  nextA: Vec,
  nextB: Vec,
): Camera {
  const prevDist = Math.hypot(prevB.x - prevA.x, prevB.y - prevA.y);
  const nextDist = Math.hypot(nextB.x - nextA.x, nextB.y - nextA.y);
  if (prevDist < 1e-3 || nextDist < 1e-3) return cam;
  const prevMid = { x: (prevA.x + prevB.x) / 2, y: (prevA.y + prevB.y) / 2 };
  const nextMid = { x: (nextA.x + nextB.x) / 2, y: (nextA.y + nextB.y) / 2 };
  const worldMid = screenToWorld(prevMid, cam);
  const zoom = clamp(cam.zoom * (nextDist / prevDist), MIN_ZOOM, MAX_ZOOM);
  return {
    x: nextMid.x - worldMid.x * zoom,
    y: nextMid.y - worldMid.y * zoom,
    zoom,
  };
}
