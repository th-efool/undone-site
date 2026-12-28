import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMERA,
  MAX_ZOOM,
  MIN_ZOOM,
  fitBounds,
  panCamera,
  pinchZoom,
  screenToWorld,
  viewportBox,
  worldToScreen,
  zoomAtPoint,
} from '../camera.js';

describe('camera', () => {
  it('round-trips worldToScreen and screenToWorld', () => {
    const cam = { x: 120, y: -40, zoom: 1.5 };
    const world = { x: 80, y: 200 };
    const screen = worldToScreen(world, cam);
    expect(screen).toEqual({ x: 240, y: 260 });
    expect(screenToWorld(screen, cam)).toEqual(world);
  });

  it('computes viewportBox and pans in screen pixels', () => {
    const cam = panCamera({ x: 100, y: 50, zoom: 2 }, 40, -10);
    expect(cam).toEqual({ x: 140, y: 40, zoom: 2 });
    expect(viewportBox({ w: 800, h: 600 }, cam)).toEqual({
      x: -70,
      y: -20,
      w: 400,
      h: 300,
    });
  });

  it('keeps the world point under the cursor fixed during zoomAtPoint and clamps zoom', () => {
    const cam = { x: 50, y: 25, zoom: 1 };
    const cursor = { x: 300, y: 200 };
    const beforeWorld = screenToWorld(cursor, cam);
    const zoomed = zoomAtPoint(cam, cursor, 2.5);
    const afterWorld = screenToWorld(cursor, zoomed);
    expect(afterWorld.x).toBeCloseTo(beforeWorld.x);
    expect(afterWorld.y).toBeCloseTo(beforeWorld.y);

    expect(zoomAtPoint(cam, cursor, 999).zoom).toBe(MAX_ZOOM);
    expect(zoomAtPoint(cam, cursor, 0.001).zoom).toBe(MIN_ZOOM);
  });

  it('fits bounds inside the viewport and falls back cleanly on empty bounds', () => {
    expect(fitBounds(null, { w: 800, h: 600 })).toEqual(DEFAULT_CAMERA);
    expect(fitBounds({ x: 0, y: 0, w: 100, h: 100 }, { w: 0, h: 0 })).toEqual(DEFAULT_CAMERA);

    const cam = fitBounds({ x: 100, y: 100, w: 200, h: 100 }, { w: 1000, h: 600 }, 50, 1.5);
    expect(cam.zoom).toBe(1.5);
    const center = worldToScreen({ x: 200, y: 150 }, cam);
    expect(center.x).toBeCloseTo(500);
    expect(center.y).toBeCloseTo(300);
  });

  it('scales and pans around the midpoint during pinchZoom', () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const next = pinchZoom(
      cam,
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 100, y: 150 },
      { x: 300, y: 150 },
    );
    expect(next.zoom).toBeCloseTo(2);
    const worldMidAfter = screenToWorld({ x: 200, y: 150 }, next);
    expect(worldMidAfter.x).toBeCloseTo(150);
    expect(worldMidAfter.y).toBeCloseTo(100);
  });
});
