import React, { useEffect, useRef } from 'react';
import { screenToWorld, worldToScreen } from '@/src/engine/coordinates';
import { readThemeFromCSS } from '@/src/engine/renderer';
import { cursorWorldRef, usePrismStore } from '@/src/store/usePrismStore';

const RULER_SIZE = 20;

function pickRulerStep(zoom: number): number {
  const targetPx = 80;
  const rawWorld = targetPx / zoom;
  const steps = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
  for (const s of steps) {
    if (s >= rawWorld) return s;
  }
  return 2000;
}

export const Rulers: React.FC = () => {
  const showRulers = usePrismStore((s) => s.showRulers);
  const topCanvasRef = useRef<HTMLCanvasElement>(null);
  const leftCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!showRulers) return;

    let rafId = 0;

    const draw = () => {
      const topCanvas = topCanvasRef.current;
      const leftCanvas = leftCanvasRef.current;
      if (topCanvas && leftCanvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = window.innerWidth;
        const height = window.innerHeight;
        const s = usePrismStore.getState();
        const theme = readThemeFromCSS();
        const step = pickRulerStep(s.viewport.zoom);
        const subStep = step / 4;

        // Top Horizontal Ruler
        if (topCanvas.width !== Math.floor(width * dpr)) {
          topCanvas.width = Math.floor(width * dpr);
          topCanvas.height = Math.floor(RULER_SIZE * dpr);
          topCanvas.style.width = `${width}px`;
          topCanvas.style.height = `${RULER_SIZE}px`;
        }
        const tctx = topCanvas.getContext('2d');
        if (tctx) {
          tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          tctx.fillStyle = theme.surface;
          tctx.fillRect(0, 0, width, RULER_SIZE);
          tctx.strokeStyle = theme.border;
          tctx.lineWidth = 1;
          tctx.beginPath();
          tctx.moveTo(0, RULER_SIZE - 0.5);
          tctx.lineTo(width, RULER_SIZE - 0.5);
          tctx.stroke();

          const worldLeft = screenToWorld({ x: 0, y: 0 }, s.viewport).x;
          const worldRight = screenToWorld({ x: width, y: 0 }, s.viewport).x;
          const start = Math.floor(worldLeft / subStep) * subStep;

          tctx.font = '500 9px "JetBrains Mono", monospace';
          tctx.textBaseline = 'top';
          tctx.textAlign = 'left';

          for (let wx = start; wx <= worldRight + subStep; wx += subStep) {
            const sx = Math.round(worldToScreen({ x: wx, y: 0 }, s.viewport).x) + 0.5;
            if (sx < RULER_SIZE) continue;
            const isMajor = Math.abs(wx % step) < 0.001 || Math.abs(Math.abs(wx % step) - step) < 0.001;
            tctx.strokeStyle = isMajor ? theme.textMuted : theme.border;
            tctx.beginPath();
            tctx.moveTo(sx, isMajor ? 5 : 13);
            tctx.lineTo(sx, RULER_SIZE);
            tctx.stroke();

            if (isMajor) {
              tctx.fillStyle = theme.textMuted;
              tctx.fillText(`${Math.round(wx)}`, sx + 3, 2);
            }
          }

          if (cursorWorldRef.current) {
            const cx = worldToScreen(cursorWorldRef.current, s.viewport).x;
            if (cx >= RULER_SIZE) {
              tctx.strokeStyle = theme.accent;
              tctx.lineWidth = 1.5;
              tctx.beginPath();
              tctx.moveTo(cx, 0);
              tctx.lineTo(cx, RULER_SIZE);
              tctx.stroke();
            }
          }
        }

        // Left Vertical Ruler
        if (leftCanvas.height !== Math.floor(height * dpr)) {
          leftCanvas.width = Math.floor(RULER_SIZE * dpr);
          leftCanvas.height = Math.floor(height * dpr);
          leftCanvas.style.width = `${RULER_SIZE}px`;
          leftCanvas.style.height = `${height}px`;
        }
        const lctx = leftCanvas.getContext('2d');
        if (lctx) {
          lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          lctx.fillStyle = theme.surface;
          lctx.fillRect(0, 0, RULER_SIZE, height);
          lctx.strokeStyle = theme.border;
          lctx.lineWidth = 1;
          lctx.beginPath();
          lctx.moveTo(RULER_SIZE - 0.5, 0);
          lctx.lineTo(RULER_SIZE - 0.5, height);
          lctx.stroke();

          const worldTop = screenToWorld({ x: 0, y: 0 }, s.viewport).y;
          const worldBottom = screenToWorld({ x: 0, y: height }, s.viewport).y;
          const start = Math.floor(worldTop / subStep) * subStep;

          lctx.font = '500 9px "JetBrains Mono", monospace';
          lctx.textBaseline = 'top';
          lctx.textAlign = 'left';

          for (let wy = start; wy <= worldBottom + subStep; wy += subStep) {
            const sy = Math.round(worldToScreen({ x: 0, y: wy }, s.viewport).y) + 0.5;
            if (sy < RULER_SIZE) continue;
            const isMajor = Math.abs(wy % step) < 0.001 || Math.abs(Math.abs(wy % step) - step) < 0.001;
            lctx.strokeStyle = isMajor ? theme.textMuted : theme.border;
            lctx.beginPath();
            lctx.moveTo(isMajor ? 5 : 13, sy);
            lctx.lineTo(RULER_SIZE, sy);
            lctx.stroke();

            if (isMajor) {
              lctx.save();
              lctx.translate(2, sy + 3);
              lctx.rotate(-Math.PI / 2);
              lctx.fillStyle = theme.textMuted;
              lctx.textAlign = 'right';
              lctx.fillText(`${Math.round(wy)}`, 0, 0);
              lctx.restore();
            }
          }

          if (cursorWorldRef.current) {
            const cy = worldToScreen(cursorWorldRef.current, s.viewport).y;
            if (cy >= RULER_SIZE) {
              lctx.strokeStyle = theme.accent;
              lctx.lineWidth = 1.5;
              lctx.beginPath();
              lctx.moveTo(0, cy);
              lctx.lineTo(RULER_SIZE, cy);
              lctx.stroke();
            }
          }
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [showRulers]);

  if (!showRulers) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-10" aria-hidden="true">
      <canvas ref={topCanvasRef} className="fixed top-0 left-0 block opacity-95" />
      <canvas ref={leftCanvasRef} className="fixed top-0 left-0 block opacity-95" />
      <div
        className="fixed top-0 left-0 border-r border-b border-[var(--prism-border)] bg-[var(--prism-surface)]"
        style={{ width: RULER_SIZE, height: RULER_SIZE }}
      />
    </div>
  );
};
