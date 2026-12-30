import React, { useEffect, useRef } from 'react';
import { getConnectorGeometry, getGroupBounds, screenToWorld } from '@/src/engine/coordinates';
import { readThemeFromCSS } from '@/src/engine/renderer';
import { Bounds, Shape } from '@/src/engine/types';
import { usePrismStore } from '@/src/store/usePrismStore';

const MAP_W = 176;
const MAP_H = 116;
const PAD = 10;

interface MinimapTransform {
  minX: number;
  minY: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

function computeMinimapTransform(
  shapes: Shape[],
  viewWorld: Bounds,
): MinimapTransform {
  const shapeBounds = getGroupBounds(shapes);
  let minX = viewWorld.x;
  let minY = viewWorld.y;
  let maxX = viewWorld.x + viewWorld.width;
  let maxY = viewWorld.y + viewWorld.height;

  if (shapeBounds) {
    minX = Math.min(minX, shapeBounds.x - 100);
    minY = Math.min(minY, shapeBounds.y - 100);
    maxX = Math.max(maxX, shapeBounds.x + shapeBounds.width + 100);
    maxY = Math.max(maxY, shapeBounds.y + shapeBounds.height + 100);
  } else {
    minX = Math.min(minX, -500);
    minY = Math.min(minY, -350);
    maxX = Math.max(maxX, 500);
    maxY = Math.max(maxY, 350);
  }

  const worldW = Math.max(100, maxX - minX);
  const worldH = Math.max(100, maxY - minY);
  const scale = Math.min((MAP_W - PAD * 2) / worldW, (MAP_H - PAD * 2) / worldH);
  const offsetX = (MAP_W - worldW * scale) / 2;
  const offsetY = (MAP_H - worldH * scale) / 2;
  return { minX, minY, scale, offsetX, offsetY };
}

export const Minimap: React.FC<{
  containerSizeRef: React.MutableRefObject<{ width: number; height: number }>;
}> = ({ containerSizeRef }) => {
  const showMinimap = usePrismStore((s) => s.showMinimap);
  const rightOpen = usePrismStore((s) => s.rightOpen);
  const shapes = usePrismStore((s) => s.shapes);
  const connectors = usePrismStore((s) => s.connectors);
  const viewport = usePrismStore((s) => s.viewport);
  const darkMode = usePrismStore((s) => s.darkMode);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef(false);
  const transformRef = useRef<MinimapTransform | null>(null);

  useEffect(() => {
    if (!showMinimap) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = MAP_W * dpr;
    canvas.height = MAP_H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const theme = readThemeFromCSS();
    const visible = shapes.filter((s) => !s.hidden);
    const viewTL = screenToWorld({ x: 0, y: 0 }, viewport);
    const viewBR = screenToWorld(
      { x: containerSizeRef.current.width, y: containerSizeRef.current.height },
      viewport,
    );
    const viewWorld: Bounds = {
      x: viewTL.x,
      y: viewTL.y,
      width: viewBR.x - viewTL.x,
      height: viewBR.y - viewTL.y,
    };

    const tr = computeMinimapTransform(visible, viewWorld);
    transformRef.current = tr;

    const toMap = (wx: number, wy: number) => ({
      x: tr.offsetX + (wx - tr.minX) * tr.scale,
      y: tr.offsetY + (wy - tr.minY) * tr.scale,
    });

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.canvasBg;
    ctx.fillRect(0, 0, MAP_W, MAP_H);

    // Connectors
    const byId = new Map(visible.map((s) => [s.id, s]));
    ctx.strokeStyle = theme.textMuted;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 0.8;
    for (const c of connectors) {
      const s = byId.get(c.sourceId);
      const t = byId.get(c.targetId);
      if (!s || !t) continue;
      const g = getConnectorGeometry(s, t, c);
      const p1 = toMap(g.start.x, g.start.y);
      const p2 = toMap(g.end.x, g.end.y);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Shapes (frames first)
    const sorted = [...visible].sort((a, b) => {
      const af = a.type === 'frame' ? -1 : 0;
      const bf = b.type === 'frame' ? -1 : 0;
      if (af !== bf) return af - bf;
      return a.zIndex - b.zIndex;
    });

    for (const s of sorted) {
      const p = toMap(s.x, s.y);
      const w = Math.max(2, s.width * tr.scale);
      const h = Math.max(2, s.height * tr.scale);
      ctx.fillStyle =
        s.type === 'frame'
          ? theme.surface
          : s.fill && s.fill !== 'transparent'
          ? s.fill
          : theme.textMuted;
      ctx.strokeStyle = s.type === 'frame' ? theme.border : theme.accent;
      ctx.lineWidth = s.type === 'frame' ? 0.8 : 0.4;
      ctx.globalAlpha = s.type === 'frame' ? 0.8 : 0.9;
      if (s.type === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(p.x + w / 2, p.y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(p.x, p.y, w, h);
        if (s.type === 'frame') ctx.strokeRect(p.x, p.y, w, h);
      }
    }
    ctx.globalAlpha = 1;

    // Active viewport rectangle
    const vp = toMap(viewWorld.x, viewWorld.y);
    const vw = viewWorld.width * tr.scale;
    const vh = viewWorld.height * tr.scale;
    ctx.fillStyle = 'rgba(91, 91, 246, 0.08)';
    ctx.fillRect(vp.x, vp.y, vw, vh);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(vp.x, vp.y, vw, vh);
  }, [showMinimap, shapes, connectors, viewport, darkMode, containerSizeRef]);

  if (!showMinimap) return null;

  const panToPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const tr = transformRef.current;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!tr) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldX = tr.minX + (mx - tr.offsetX) / tr.scale;
    const worldY = tr.minY + (my - tr.offsetY) / tr.scale;
    const s = usePrismStore.getState();
    const cw = containerSizeRef.current.width;
    const ch = containerSizeRef.current.height;
    s.setViewport({
      ...s.viewport,
      panX: cw / 2 - worldX * s.viewport.zoom,
      panY: ch / 2 - worldY * s.viewport.zoom,
    });
  };

  return (
    <div
      className={`fixed bottom-3 z-20 hidden sm:block overflow-hidden rounded-xl border border-[var(--prism-border)] bg-[var(--prism-surface)] shadow-sm transition-all duration-150 ${
        rightOpen ? 'right-[276px]' : 'right-3'
      }`}
      aria-label="Canvas minimap"
    >
      <canvas
        ref={canvasRef}
        style={{ width: MAP_W, height: MAP_H }}
        className="block cursor-crosshair touch-none"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          panToPointer(e);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) panToPointer(e);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      />
    </div>
  );
};
