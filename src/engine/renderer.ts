import {
  boundsIntersect,
  getAnchorPoint,
  getConnectorGeometry,
  getGroupBounds,
  getRotatedAABB,
  getSelectionHandles,
  getShapeCenter,
  rotatePoint,
  screenToWorld,
  worldToScreen,
} from './coordinates';
import { SpatialGridIndex } from './spatialIndex';
import {
  AnchorSide,
  Bounds,
  Connector,
  HandleId,
  MeasureLine,
  Point,
  RenderStats,
  Shape,
  SnapGuide,
  StrokeStyle,
  Viewport,
} from './types';

export interface RenderTheme {
  canvasBg: string;
  gridDot: string;
  gridLine: string;
  accent: string;
  snap: string;
  surface: string;
  text: string;
  textMuted: string;
  border: string;
}

export interface RenderSceneState {
  width: number;
  height: number;
  dpr: number;
  viewport: Viewport;
  shapes: Shape[];
  connectors: Connector[];
  spatialIndex: SpatialGridIndex;
  selectedIds: string[];
  selectedConnectorId: string | null;
  hoveredId: string | null;
  hoveredHandle: HandleId | null;
  draftShape: Shape | null;
  draftConnector: { startWorld: Point; currentWorld: Point } | null;
  marqueeWorld: Bounds | null;
  snapGuides: SnapGuide[];
  measureLines: MeasureLine[];
  showGrid: boolean;
  xrayEnabled: boolean;
  showPortsForId: string | null;
  editingShapeId: string | null;
  rotatingAngleReadout: number | null;
  theme: RenderTheme;
}

export function readThemeFromCSS(): RenderTheme {
  const styles = getComputedStyle(document.documentElement);
  const get = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  return {
    canvasBg: get('--prism-canvas', '#F7F7F5'),
    gridDot: get('--prism-grid-dot', 'rgba(28,28,30,0.14)'),
    gridLine: get('--prism-grid-line', 'rgba(28,28,30,0.06)'),
    accent: get('--prism-accent', '#5B5BF6'),
    snap: get('--prism-snap', '#FF5A5F'),
    surface: get('--prism-surface', '#FFFFFF'),
    text: get('--prism-text', '#1C1C1E'),
    textMuted: get('--prism-text-muted', '#7A7A7E'),
    border: get('--prism-border', '#E4E4E2'),
  };
}

function pickGridStep(zoom: number): number {
  const raw = 28 / zoom;
  for (const s of [4, 8, 16, 24, 32, 64, 128, 256, 512]) {
    if (s >= raw) return s;
  }
  return 512;
}

function applyDash(ctx: CanvasRenderingContext2D, style: StrokeStyle | undefined, sw: number) {
  if (style === 'dashed') ctx.setLineDash([Math.max(4, sw * 3.5), Math.max(3, sw * 2.5)]);
  else if (style === 'dotted') ctx.setLineDash([Math.max(1.2, sw), Math.max(3, sw * 2.4)]);
  else ctx.setLineDash([]);
}

function drawGrid(ctx: CanvasRenderingContext2D, state: RenderSceneState): void {
  const { width, height, viewport, theme } = state;
  const worldTL = screenToWorld({ x: 0, y: 0 }, viewport);
  const worldBR = screenToWorld({ x: width, y: height }, viewport);

  const step = pickGridStep(viewport.zoom);
  const startX = Math.floor(worldTL.x / step) * step;
  const startY = Math.floor(worldTL.y / step) * step;

  const originScreen = worldToScreen({ x: 0, y: 0 }, viewport);
  ctx.save();
  ctx.strokeStyle = theme.gridLine;
  ctx.lineWidth = 1;
  if (originScreen.x >= -1 && originScreen.x <= width + 1) {
    ctx.beginPath();
    ctx.moveTo(Math.round(originScreen.x) + 0.5, 0);
    ctx.lineTo(Math.round(originScreen.x) + 0.5, height);
    ctx.stroke();
  }
  if (originScreen.y >= -1 && originScreen.y <= height + 1) {
    ctx.beginPath();
    ctx.moveTo(0, Math.round(originScreen.y) + 0.5);
    ctx.lineTo(width, Math.round(originScreen.y) + 0.5);
    ctx.stroke();
  }

  ctx.fillStyle = theme.gridDot;
  const dotRadius = viewport.zoom < 0.25 ? 0.9 : viewport.zoom > 3 ? 1.5 : 1.15;
  for (let wx = startX; wx <= worldBR.x + step; wx += step) {
    const sx = worldToScreen({ x: wx, y: 0 }, viewport).x;
    for (let wy = startY; wy <= worldBR.y + step; wy += step) {
      const sy = worldToScreen({ x: 0, y: wy }, viewport).y;
      ctx.beginPath();
      ctx.arc(sx, sy, dotRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawXRayOverlay(
  ctx: CanvasRenderingContext2D,
  state: RenderSceneState,
  cullRect: Bounds,
): void {
  const { viewport, spatialIndex, theme } = state;
  const cells = spatialIndex.getOccupiedCells();

  ctx.save();
  for (const cell of cells) {
    const cellRect: Bounds = { x: cell.x, y: cell.y, width: cell.size, height: cell.size };
    if (!boundsIntersect(cellRect, cullRect)) continue;
    const tl = worldToScreen({ x: cell.x, y: cell.y }, viewport);
    const sz = cell.size * viewport.zoom;

    ctx.fillStyle = 'rgba(91, 91, 246, 0.055)';
    ctx.fillRect(tl.x, tl.y, sz, sz);
    ctx.strokeStyle = 'rgba(91, 91, 246, 0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(tl.x, tl.y, sz, sz);
    ctx.setLineDash([]);

    if (sz >= 42) {
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = theme.accent;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillText(`cell(${cell.cx},${cell.cy}) · ${cell.count}`, tl.x + 6, tl.y + 6);
    }
  }
  ctx.restore();
}

export function drawShape(
  ctx: CanvasRenderingContext2D,
  shape: Shape,
  viewport: Viewport,
  isEditing: boolean,
  isDraft = false,
  theme?: RenderTheme,
): void {
  const center = getShapeCenter(shape);
  const screenCenter = worldToScreen(center, viewport);
  const screenW = shape.width * viewport.zoom;
  const screenH = shape.height * viewport.zoom;
  const scaledStroke = Math.max(0.75, shape.strokeWidth * viewport.zoom);
  const opacity = shape.opacity ?? 1;

  ctx.save();
  ctx.translate(screenCenter.x, screenCenter.y);
  if (shape.rotation) ctx.rotate((shape.rotation * Math.PI) / 180);
  ctx.globalAlpha = isDraft ? opacity * 0.72 : opacity;
  applyDash(ctx, shape.strokeStyle, scaledStroke);

  if (shape.type === 'frame') {
    const r = (shape.cornerRadius ?? 12) * Math.min(1.5, viewport.zoom);
    ctx.beginPath();
    ctx.roundRect(-screenW / 2, -screenH / 2, screenW, screenH, Math.max(0, r));
    if (shape.fill && shape.fill !== 'transparent') {
      ctx.fillStyle = shape.fill;
      ctx.fill();
    }
    ctx.strokeStyle = shape.stroke || '#D4D4D8';
    ctx.lineWidth = Math.max(1, scaledStroke);
    ctx.stroke();

    // Crisp frame title above top-left corner
    if (!isEditing) {
      ctx.setLineDash([]);
      ctx.font = `600 ${Math.max(10, Math.min(15, 12 * Math.sqrt(viewport.zoom)))}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = theme?.textMuted || '#7A7A7E';
      ctx.textBaseline = 'bottom';
      ctx.textAlign = 'left';
      ctx.fillText(shape.name || shape.text || 'Frame', -screenW / 2 + 2, -screenH / 2 - 6);
    }
  } else if (shape.type === 'rectangle') {
    const maxR = Math.min(screenW, screenH) / 2;
    const r = Math.min(maxR, (shape.cornerRadius ?? 6) * viewport.zoom);
    ctx.beginPath();
    ctx.roundRect(-screenW / 2, -screenH / 2, screenW, screenH, Math.max(0, r));
    if (shape.fill && shape.fill !== 'transparent') {
      ctx.fillStyle = shape.fill;
      ctx.fill();
    }
    if (shape.stroke && shape.stroke !== 'transparent' && shape.strokeWidth > 0) {
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = scaledStroke;
      ctx.stroke();
    }
    if (shape.text && !isEditing) {
      ctx.setLineDash([]);
      ctx.font = `500 ${Math.max(6, (shape.fontSize ?? 14) * viewport.zoom)}px "DM Sans", sans-serif`;
      ctx.fillStyle = shape.stroke === '#FFFFFF' || shape.fill === '#1C1C1E' || shape.fill === '#5B5BF6' ? '#FFFFFF' : '#1C1C1E';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shape.text, 0, 0, Math.max(10, screenW - 12 * viewport.zoom));
    }
  } else if (shape.type === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(0.5, screenW / 2), Math.max(0.5, screenH / 2), 0, 0, Math.PI * 2);
    if (shape.fill && shape.fill !== 'transparent') {
      ctx.fillStyle = shape.fill;
      ctx.fill();
    }
    if (shape.stroke && shape.stroke !== 'transparent' && shape.strokeWidth > 0) {
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = scaledStroke;
      ctx.stroke();
    }
    if (shape.text && !isEditing) {
      ctx.setLineDash([]);
      ctx.font = `500 ${Math.max(6, (shape.fontSize ?? 14) * viewport.zoom)}px "DM Sans", sans-serif`;
      ctx.fillStyle = shape.fill === '#1C1C1E' || shape.fill === '#5B5BF6' ? '#FFFFFF' : '#1C1C1E';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shape.text, 0, 0, Math.max(10, screenW * 0.72));
    }
  } else if (shape.type === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(0, -screenH / 2);
    ctx.lineTo(screenW / 2, 0);
    ctx.lineTo(0, screenH / 2);
    ctx.lineTo(-screenW / 2, 0);
    ctx.closePath();
    if (shape.fill && shape.fill !== 'transparent') {
      ctx.fillStyle = shape.fill;
      ctx.fill();
    }
    if (shape.stroke && shape.stroke !== 'transparent' && shape.strokeWidth > 0) {
      ctx.strokeStyle = shape.stroke;
      ctx.lineWidth = scaledStroke;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    if (shape.text && !isEditing) {
      ctx.setLineDash([]);
      ctx.font = `600 ${Math.max(6, (shape.fontSize ?? 13) * viewport.zoom)}px "DM Sans", sans-serif`;
      ctx.fillStyle = '#1C1C1E';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shape.text, 0, 0, Math.max(10, screenW * 0.6));
    }
  } else if (shape.type === 'line') {
    ctx.beginPath();
    if (shape.lineFlipY) {
      ctx.moveTo(-screenW / 2, screenH / 2);
      ctx.lineTo(screenW / 2, -screenH / 2);
    } else {
      ctx.moveTo(-screenW / 2, -screenH / 2);
      ctx.lineTo(screenW / 2, screenH / 2);
    }
    ctx.strokeStyle = shape.stroke === 'transparent' ? '#1C1C1E' : shape.stroke;
    ctx.lineWidth = Math.max(1.2, scaledStroke);
    ctx.lineCap = 'round';
    ctx.stroke();
  } else if (shape.type === 'text' && !isEditing) {
    ctx.setLineDash([]);
    const content = shape.text ?? 'Text';
    const fontPx = Math.max(4, (shape.fontSize ?? 20) * viewport.zoom);
    ctx.font = `600 ${fontPx}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
    ctx.fillStyle = shape.fill === 'transparent' ? shape.stroke : shape.fill;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const lines = content.split('\n');
    const lineHeight = fontPx * 1.3;
    lines.forEach((line, idx) => {
      ctx.fillText(line, -screenW / 2 + 2 * viewport.zoom, -screenH / 2 + 2 * viewport.zoom + idx * lineHeight);
    });
  }

  ctx.restore();
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  tip: Point,
  angleRad: number,
  color: string,
  size = 9,
) {
  ctx.save();
  ctx.translate(tip.x, tip.y);
  ctx.rotate(angleRad);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.56);
  ctx.lineTo(-size * 0.78, 0);
  ctx.lineTo(-size, size * 0.56);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawConnector(
  ctx: CanvasRenderingContext2D,
  connector: Connector,
  source: Shape,
  target: Shape,
  viewport: Viewport,
  isSelected: boolean,
  theme: RenderTheme,
): void {
  const g = getConnectorGeometry(source, target, connector);
  const s = worldToScreen(g.start, viewport);
  const e = worldToScreen(g.end, viewport);
  const c1 = worldToScreen(g.c1, viewport);
  const c2 = worldToScreen(g.c2, viewport);

  ctx.save();
  if (isSelected) {
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = Math.max(6, connector.strokeWidth * viewport.zoom + 6);
    ctx.beginPath();
    if (connector.route === 'curved') {
      ctx.moveTo(s.x, s.y);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, e.x, e.y);
    } else {
      g.poly.forEach((p, idx) => {
        const sp = worldToScreen(p, viewport);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const sw = Math.max(1.25, connector.strokeWidth * Math.min(1.8, Math.max(0.75, viewport.zoom)));
  ctx.strokeStyle = isSelected ? theme.accent : connector.stroke;
  ctx.lineWidth = sw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  applyDash(ctx, connector.strokeStyle, sw);

  ctx.beginPath();
  if (connector.route === 'curved') {
    ctx.moveTo(s.x, s.y);
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, e.x, e.y);
  } else {
    g.poly.forEach((p, idx) => {
      const sp = worldToScreen(p, viewport);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
  }
  ctx.stroke();
  ctx.setLineDash([]);

  if (connector.arrowEnd) {
    drawArrowhead(
      ctx,
      e,
      g.endAngleRad,
      isSelected ? theme.accent : connector.stroke,
      Math.max(7, Math.min(12, 9 * Math.sqrt(viewport.zoom))),
    );
  }

  if (connector.label) {
    const mp = worldToScreen(g.midpoint, viewport);
    ctx.font = '600 10.5px "DM Sans", sans-serif';
    const tw = ctx.measureText(connector.label).width;
    ctx.fillStyle = theme.surface;
    ctx.strokeStyle = isSelected ? theme.accent : theme.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(mp.x - (tw + 14) / 2, mp.y - 10, tw + 14, 20, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(connector.label, mp.x, mp.y);
  }

  ctx.restore();
}

function drawAnchorPorts(
  ctx: CanvasRenderingContext2D,
  shape: Shape,
  viewport: Viewport,
  theme: RenderTheme,
): void {
  if (shape.hidden || shape.type === 'line' || shape.type === 'frame') return;
  const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left'];
  const offset = 14;
  ctx.save();
  for (const side of sides) {
    const sp = worldToScreen(getAnchorPoint(shape, side), viewport);
    const ox = side === 'left' ? sp.x - offset : side === 'right' ? sp.x + offset : sp.x;
    const oy = side === 'top' ? sp.y - offset : side === 'bottom' ? sp.y + offset : sp.y;
    ctx.beginPath();
    ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
}

function drawSelectionChrome(
  ctx: CanvasRenderingContext2D,
  selected: Shape[],
  viewport: Viewport,
  hoveredHandle: HandleId | null,
  rotatingAngle: number | null,
  theme: RenderTheme,
): void {
  const bounds = getGroupBounds(selected);
  if (!bounds) return;

  const isSingle = selected.length === 1;
  const rotation = isSingle ? selected[0].rotation : 0;

  if (!isSingle) {
    ctx.save();
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1;
    for (const s of selected) {
      const c = getShapeCenter(s);
      const sc = worldToScreen(c, viewport);
      ctx.save();
      ctx.translate(sc.x, sc.y);
      if (s.rotation) ctx.rotate((s.rotation * Math.PI) / 180);
      ctx.strokeRect((-s.width * viewport.zoom) / 2, (-s.height * viewport.zoom) / 2, s.width * viewport.zoom, s.height * viewport.zoom);
      ctx.restore();
    }
    ctx.restore();
  }

  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const sc = worldToScreen(center, viewport);
  const sw = bounds.width * viewport.zoom;
  const sh = bounds.height * viewport.zoom;

  ctx.save();
  ctx.translate(sc.x, sc.y);
  if (rotation) ctx.rotate((rotation * Math.PI) / 180);
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-sw / 2, -sh / 2, sw, sh);
  ctx.beginPath();
  ctx.moveTo(0, -sh / 2);
  ctx.lineTo(0, -sh / 2 - 28);
  ctx.stroke();
  ctx.restore();

  const handles = getSelectionHandles(bounds, rotation, viewport);
  for (const h of handles) {
    const isHovered = hoveredHandle === h.id;
    ctx.save();
    if (h.id === 'rotate') {
      ctx.beginPath();
      ctx.arc(h.screen.x, h.screen.y, isHovered ? 6 : 5, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? theme.accent : theme.surface;
      ctx.fill();
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.75;
      ctx.stroke();
    } else {
      const sz = isHovered ? 9.5 : 8;
      ctx.fillStyle = isHovered ? theme.accent : theme.surface;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(h.screen.x - sz / 2, h.screen.y - sz / 2, sz, sz, 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  const dimText = `${Math.round(bounds.width)} × ${Math.round(bounds.height)}`;
  const bottomWorld = rotatePoint({ x: center.x, y: bounds.y + bounds.height }, center, rotation);
  const bs = worldToScreen(bottomWorld, viewport);
  ctx.save();
  ctx.font = '500 10.5px "JetBrains Mono", monospace';
  const tw = ctx.measureText(dimText).width;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.roundRect(bs.x - (tw + 12) / 2, bs.y + 12, tw + 12, 19, 4);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(dimText, bs.x, bs.y + 21.5);
  ctx.restore();

  if (rotatingAngle !== null) {
    const rotHandle = handles.find((h) => h.id === 'rotate');
    if (rotHandle) {
      const label = `${Math.round(rotatingAngle)}°`;
      ctx.save();
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      const lw = ctx.measureText(label).width;
      ctx.fillStyle = '#1C1C1E';
      ctx.beginPath();
      ctx.roundRect(rotHandle.screen.x - (lw + 12) / 2, rotHandle.screen.y - 28, lw + 12, 19, 4);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, rotHandle.screen.x, rotHandle.screen.y - 18.5);
      ctx.restore();
    }
  }
}

function drawSnapGuides(
  ctx: CanvasRenderingContext2D,
  guides: SnapGuide[],
  viewport: Viewport,
  snapColor: string,
): void {
  if (guides.length === 0) return;
  ctx.save();
  ctx.strokeStyle = snapColor;
  ctx.lineWidth = 1.2;

  for (const g of guides) {
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    const p1 =
      g.axis === 'x'
        ? worldToScreen({ x: g.position, y: g.start }, viewport)
        : worldToScreen({ x: g.start, y: g.position }, viewport);
    const p2 =
      g.axis === 'x'
        ? worldToScreen({ x: g.position, y: g.end }, viewport)
        : worldToScreen({ x: g.end, y: g.position }, viewport);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    ctx.setLineDash([]);
    for (const tick of g.ticks) {
      const pt = worldToScreen(tick, viewport);
      ctx.beginPath();
      ctx.moveTo(pt.x - 3, pt.y - 3);
      ctx.lineTo(pt.x + 3, pt.y + 3);
      ctx.moveTo(pt.x + 3, pt.y - 3);
      ctx.lineTo(pt.x - 3, pt.y + 3);
      ctx.stroke();
    }

    if (g.label) {
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      ctx.font = '600 10px "JetBrains Mono", monospace';
      const lw = ctx.measureText(g.label).width;
      ctx.fillStyle = snapColor;
      ctx.beginPath();
      ctx.roundRect(mx - (lw + 10) / 2, my - 9, lw + 10, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(g.label, mx, my);
    }
  }
  ctx.restore();
}

function drawMeasureLines(
  ctx: CanvasRenderingContext2D,
  lines: MeasureLine[],
  viewport: Viewport,
  snapColor: string,
): void {
  if (lines.length === 0) return;
  ctx.save();
  ctx.strokeStyle = snapColor;
  ctx.lineWidth = 1.25;

  for (const m of lines) {
    const p1 = worldToScreen({ x: m.x1, y: m.y1 }, viewport);
    const p2 = worldToScreen({ x: m.x2, y: m.y2 }, viewport);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    // Small end caps
    const isH = Math.abs(p1.y - p2.y) < 1;
    for (const p of [p1, p2]) {
      ctx.beginPath();
      if (isH) {
        ctx.moveTo(p.x, p.y - 4);
        ctx.lineTo(p.x, p.y + 4);
      } else {
        ctx.moveTo(p.x - 4, p.y);
        ctx.lineTo(p.x + 4, p.y);
      }
      ctx.stroke();
    }

    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    ctx.font = '600 10px "JetBrains Mono", monospace';
    const tw = ctx.measureText(m.label).width;
    ctx.fillStyle = snapColor;
    ctx.beginPath();
    ctx.roundRect(mx - (tw + 10) / 2, my - 9, tw + 10, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(m.label, mx, my);
  }
  ctx.restore();
}

export function renderPrismCanvas(
  ctx: CanvasRenderingContext2D,
  state: RenderSceneState,
): RenderStats {
  const t0 = performance.now();
  const { width, height, dpr, viewport, theme } = state;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = theme.canvasBg;
  ctx.fillRect(0, 0, width, height);

  if (state.showGrid) drawGrid(ctx, state);

  const viewTL = screenToWorld({ x: 0, y: 0 }, viewport);
  const viewBR = screenToWorld({ x: width, y: height }, viewport);
  const cullRect: Bounds = {
    x: viewTL.x - 60 / viewport.zoom,
    y: viewTL.y - 60 / viewport.zoom,
    width: viewBR.x - viewTL.x + 120 / viewport.zoom,
    height: viewBR.y - viewTL.y + 120 / viewport.zoom,
  };

  if (state.xrayEnabled) {
    drawXRayOverlay(ctx, state, cullRect);
  }

  const shapesById = new Map<string, Shape>();
  const sorted = [...state.shapes].sort((a, b) => {
    const af = a.type === 'frame' ? -1 : 0;
    const bf = b.type === 'frame' ? -1 : 0;
    if (af !== bf) return af - bf;
    return a.zIndex - b.zIndex;
  });

  const selectedSet = new Set(state.selectedIds);
  const selectedShapes: Shape[] = [];
  let drawn = 0;

  // 1. Draw frames behind connectors
  for (const s of sorted) {
    shapesById.set(s.id, s);
    if (s.hidden) continue;
    if (selectedSet.has(s.id)) selectedShapes.push(s);
    if (s.type !== 'frame') continue;
    if (!boundsIntersect(getRotatedAABB(s), cullRect)) continue;
    drawShape(ctx, s, viewport, state.editingShapeId === s.id, false, theme);
    drawn++;
  }

  // 2. Draw smart magnetic connectors
  for (const con of state.connectors) {
    const src = shapesById.get(con.sourceId);
    const tgt = shapesById.get(con.targetId);
    if (!src || !tgt || src.hidden || tgt.hidden) continue;
    drawConnector(ctx, con, src, tgt, viewport, state.selectedConnectorId === con.id, theme);
  }

  // 3. Draw main shapes & optional X-Ray broad-phase AABBs
  for (const s of sorted) {
    if (s.hidden || s.type === 'frame') continue;
    const aabb = getRotatedAABB(s);
    if (!boundsIntersect(aabb, cullRect)) continue;
    drawShape(ctx, s, viewport, state.editingShapeId === s.id, false, theme);
    drawn++;

    if (state.xrayEnabled) {
      const tl = worldToScreen({ x: aabb.x, y: aabb.y }, viewport);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 90, 95, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tl.x, tl.y, aabb.width * viewport.zoom, aabb.height * viewport.zoom);
      ctx.restore();
    }
  }

  // 4. Draft connector preview line
  if (state.draftConnector) {
    const s = worldToScreen(state.draftConnector.startWorld, viewport);
    const e = worldToScreen(state.draftConnector.currentWorld, viewport);
    ctx.save();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(e.x, e.y);
    ctx.stroke();
    ctx.setLineDash([]);
    drawArrowhead(ctx, e, Math.atan2(e.y - s.y, e.x - s.x), theme.accent, 9);
    ctx.restore();
  }

  // 5. Draft shape preview
  if (state.draftShape) {
    drawShape(ctx, state.draftShape, viewport, false, true, theme);
  }

  // 6. Selection bounding box & screen-invariant handles
  if (selectedShapes.length > 0 && !state.editingShapeId) {
    drawSelectionChrome(ctx, selectedShapes, viewport, state.hoveredHandle, state.rotatingAngleReadout, theme);
  }

  // 7. Magnetic anchor ports
  if (state.showPortsForId) {
    const portShape = shapesById.get(state.showPortsForId);
    if (portShape) drawAnchorPorts(ctx, portShape, viewport, theme);
  }

  // 8. Marquee rubber-band
  if (state.marqueeWorld) {
    const p1 = worldToScreen({ x: state.marqueeWorld.x, y: state.marqueeWorld.y }, viewport);
    const p2 = worldToScreen(
      { x: state.marqueeWorld.x + state.marqueeWorld.width, y: state.marqueeWorld.y + state.marqueeWorld.height },
      viewport,
    );
    ctx.save();
    ctx.fillStyle = theme.accent;
    ctx.globalAlpha = 0.09;
    ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.restore();
  }

  // 9. Snap guides & Alt-hover measurement redlines
  drawSnapGuides(ctx, state.snapGuides, viewport, theme.snap);
  drawMeasureLines(ctx, state.measureLines, viewport, theme.snap);

  const visibleTotal = state.shapes.filter((s) => !s.hidden).length;
  return {
    totalShapes: visibleTotal,
    drawnShapes: drawn,
    culledShapes: Math.max(0, visibleTotal - drawn),
    activeCells: state.spatialIndex.cellCount,
    connectorsCount: state.connectors.length,
    frameTimeMs: Number((performance.now() - t0).toFixed(2)),
    zoomPct: Math.round(viewport.zoom * 100),
  };
}
