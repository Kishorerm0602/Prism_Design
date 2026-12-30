import {
  AnchorSide,
  Bounds,
  Connector,
  HandleDescriptor,
  HandleId,
  MeasureLine,
  Point,
  Shape,
  Viewport,
} from './types';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8.0;
export const MIN_SHAPE_SIZE = 2;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampZoom(zoom: number): number {
  return clamp(Number(zoom.toFixed(4)), MIN_ZOOM, MAX_ZOOM);
}

/**
 * The ONLY two functions allowed to cross the screen <-> world coordinate boundary.
 */
export function screenToWorld(screenPoint: Point, viewport: Viewport): Point {
  return {
    x: (screenPoint.x - viewport.panX) / viewport.zoom,
    y: (screenPoint.y - viewport.panY) / viewport.zoom,
  };
}

export function worldToScreen(worldPoint: Point, viewport: Viewport): Point {
  return {
    x: worldPoint.x * viewport.zoom + viewport.panX,
    y: worldPoint.y * viewport.zoom + viewport.panY,
  };
}

export function zoomAtScreenPoint(
  viewport: Viewport,
  nextZoomRaw: number,
  screenAnchor: Point,
): Viewport {
  const nextZoom = clampZoom(nextZoomRaw);
  const worldUnderCursor = screenToWorld(screenAnchor, viewport);
  return {
    zoom: nextZoom,
    panX: screenAnchor.x - worldUnderCursor.x * nextZoom,
    panY: screenAnchor.y - worldUnderCursor.y * nextZoom,
  };
}

export function getShapeCenter(shape: Pick<Shape, 'x' | 'y' | 'width' | 'height'>): Point {
  return {
    x: shape.x + shape.width / 2,
    y: shape.y + shape.height / 2,
  };
}

export function rotatePoint(point: Point, origin: Point, angleDeg: number): Point {
  if (!angleDeg) return point;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  return {
    x: origin.x + dx * cos - dy * sin,
    y: origin.y + dx * sin + dy * cos,
  };
}

export function getShapeCorners(shape: Shape): [Point, Point, Point, Point] {
  const center = getShapeCenter(shape);
  const raw: [Point, Point, Point, Point] = [
    { x: shape.x, y: shape.y },
    { x: shape.x + shape.width, y: shape.y },
    { x: shape.x + shape.width, y: shape.y + shape.height },
    { x: shape.x, y: shape.y + shape.height },
  ];
  if (!shape.rotation) return raw;
  return [
    rotatePoint(raw[0], center, shape.rotation),
    rotatePoint(raw[1], center, shape.rotation),
    rotatePoint(raw[2], center, shape.rotation),
    rotatePoint(raw[3], center, shape.rotation),
  ];
}

export function getRotatedAABB(shape: Shape): Bounds {
  const corners = getShapeCorners(shape);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
  }
  const pad = shape.type === 'line' ? Math.max(4, shape.strokeWidth / 2) : shape.strokeWidth / 2;
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(MIN_SHAPE_SIZE, maxX - minX + pad * 2),
    height: Math.max(MIN_SHAPE_SIZE, maxY - minY + pad * 2),
  };
}

export function getLineEndpoints(shape: Shape): { a: Point; b: Point } {
  const center = getShapeCenter(shape);
  const rawA: Point = shape.lineFlipY
    ? { x: shape.x, y: shape.y + shape.height }
    : { x: shape.x, y: shape.y };
  const rawB: Point = shape.lineFlipY
    ? { x: shape.x + shape.width, y: shape.y }
    : { x: shape.x + shape.width, y: shape.y + shape.height };
  return {
    a: rotatePoint(rawA, center, shape.rotation),
    b: rotatePoint(rawB, center, shape.rotation),
  };
}

export function getGroupBounds(shapes: Shape[]): Bounds | null {
  if (shapes.length === 0) return null;
  if (shapes.length === 1) {
    const s = shapes[0];
    return { x: s.x, y: s.y, width: s.width, height: s.height };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of shapes) {
    const aabb = getRotatedAABB(s);
    if (aabb.x < minX) minX = aabb.x;
    if (aabb.y < minY) minY = aabb.y;
    if (aabb.x + aabb.width > maxX) maxX = aabb.x + aabb.width;
    if (aabb.y + aabb.height > maxY) maxY = aabb.y + aabb.height;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(MIN_SHAPE_SIZE, maxX - minX),
    height: Math.max(MIN_SHAPE_SIZE, maxY - minY),
  };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function getAnchorPoint(shape: Shape, side: AnchorSide): Point {
  const c = getShapeCenter(shape);
  let p: Point;
  if (side === 'top') p = { x: c.x, y: shape.y };
  else if (side === 'right') p = { x: shape.x + shape.width, y: c.y };
  else if (side === 'bottom') p = { x: c.x, y: shape.y + shape.height };
  else p = { x: shape.x, y: c.y };
  return rotatePoint(p, c, shape.rotation);
}

export function sideNormal(side: AnchorSide): Point {
  if (side === 'top') return { x: 0, y: -1 };
  if (side === 'right') return { x: 1, y: 0 };
  if (side === 'bottom') return { x: 0, y: 1 };
  return { x: -1, y: 0 };
}

export function pickBestAnchors(
  source: Shape,
  target: Shape,
  prefSrc: AnchorSide | 'auto',
  prefTgt: AnchorSide | 'auto',
): { sourceSide: AnchorSide; targetSide: AnchorSide } {
  const sc = getShapeCenter(source);
  const tc = getShapeCenter(target);
  const dx = tc.x - sc.x;
  const dy = tc.y - sc.y;

  const autoSrc: AnchorSide =
    Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top';
  const autoTgt: AnchorSide =
    Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom';

  return {
    sourceSide: prefSrc === 'auto' ? autoSrc : prefSrc,
    targetSide: prefTgt === 'auto' ? autoTgt : prefTgt,
  };
}

export interface ConnectorGeometry {
  start: Point;
  end: Point;
  c1: Point;
  c2: Point;
  poly: Point[];
  midpoint: Point;
  endAngleRad: number;
}

export function getConnectorGeometry(
  source: Shape,
  target: Shape,
  connector: Pick<Connector, 'sourceAnchor' | 'targetAnchor' | 'route'>,
): ConnectorGeometry {
  const { sourceSide, targetSide } = pickBestAnchors(
    source,
    target,
    connector.sourceAnchor,
    connector.targetAnchor,
  );
  const start = getAnchorPoint(source, sourceSide);
  const end = getAnchorPoint(target, targetSide);

  if (connector.route === 'straight') {
    return {
      start,
      end,
      c1: start,
      c2: end,
      poly: [start, end],
      midpoint: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      endAngleRad: Math.atan2(end.y - start.y, end.x - start.x),
    };
  }

  if (connector.route === 'orthogonal') {
    const pad = 26;
    const n1 = sideNormal(sourceSide);
    const n2 = sideNormal(targetSide);
    const sOut = { x: start.x + n1.x * pad, y: start.y + n1.y * pad };
    const tOut = { x: end.x + n2.x * pad, y: end.y + n2.y * pad };
    const h1 = sourceSide === 'left' || sourceSide === 'right';
    const h2 = targetSide === 'left' || targetSide === 'right';
    const poly: Point[] = [start, sOut];

    if (h1 && h2) {
      const midX = (sOut.x + tOut.x) / 2;
      poly.push({ x: midX, y: sOut.y }, { x: midX, y: tOut.y });
    } else if (!h1 && !h2) {
      const midY = (sOut.y + tOut.y) / 2;
      poly.push({ x: sOut.x, y: midY }, { x: tOut.x, y: midY });
    } else if (h1) {
      poly.push({ x: tOut.x, y: sOut.y });
    } else {
      poly.push({ x: sOut.x, y: tOut.y });
    }
    poly.push(tOut, end);
    const midIdx = Math.floor(poly.length / 2);
    const prev = poly[poly.length - 2];
    return {
      start,
      end,
      c1: sOut,
      c2: tOut,
      poly,
      midpoint: {
        x: (poly[midIdx - 1].x + poly[midIdx].x) / 2,
        y: (poly[midIdx - 1].y + poly[midIdx].y) / 2,
      },
      endAngleRad: Math.atan2(end.y - prev.y, end.x - prev.x),
    };
  }

  // Smooth Cubic Bezier
  const dist = Math.hypot(end.x - start.x, end.y - start.y);
  const tension = Math.min(140, Math.max(40, dist * 0.42));
  const n1 = sideNormal(sourceSide);
  const n2 = sideNormal(targetSide);
  const c1 = { x: start.x + n1.x * tension, y: start.y + n1.y * tension };
  const c2 = { x: end.x + n2.x * tension, y: end.y + n2.y * tension };
  const midpoint = {
    x: 0.125 * start.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * end.x,
    y: 0.125 * start.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * end.y,
  };
  return {
    start,
    end,
    c1,
    c2,
    poly: [start, end],
    midpoint,
    endAngleRad: Math.atan2(end.y - c2.y, end.x - c2.x),
  };
}

/**
 * Figma-style Alt-hover distance measurement lines between two shapes' rotated AABBs.
 */
export function computeMeasureLines(source: Shape, target: Shape): MeasureLine[] {
  const a = getRotatedAABB(source);
  const b = getRotatedAABB(target);
  const lines: MeasureLine[] = [];

  const aMidX = a.x + a.width / 2;
  const aMidY = a.y + a.height / 2;

  // Horizontal gap
  if (a.x + a.width < b.x) {
    const gap = Math.round(b.x - (a.x + a.width));
    if (gap > 0) {
      const y = Math.max(a.y, Math.min(a.y + a.height, b.y + b.height / 2));
      lines.push({ x1: a.x + a.width, y1: y, x2: b.x, y2: y, label: `${gap}` });
    }
  } else if (b.x + b.width < a.x) {
    const gap = Math.round(a.x - (b.x + b.width));
    if (gap > 0) {
      const y = Math.max(a.y, Math.min(a.y + a.height, b.y + b.height / 2));
      lines.push({ x1: b.x + b.width, y1: y, x2: a.x, y2: y, label: `${gap}` });
    }
  } else {
    // Left inset distance
    const dx = Math.round(Math.abs(a.x - b.x));
    if (dx > 1) {
      lines.push({ x1: Math.min(a.x, b.x), y1: aMidY, x2: Math.max(a.x, b.x), y2: aMidY, label: `${dx}` });
    }
  }

  // Vertical gap
  if (a.y + a.height < b.y) {
    const gap = Math.round(b.y - (a.y + a.height));
    if (gap > 0) {
      const x = Math.max(a.x, Math.min(a.x + a.width, b.x + b.width / 2));
      lines.push({ x1: x, y1: a.y + a.height, x2: x, y2: b.y, label: `${gap}` });
    }
  } else if (b.y + b.height < a.y) {
    const gap = Math.round(a.y - (b.y + b.height));
    if (gap > 0) {
      const x = Math.max(a.x, Math.min(a.x + a.width, b.x + b.width / 2));
      lines.push({ x1: x, y1: b.y + b.height, x2: x, y2: a.y, label: `${gap}` });
    }
  } else {
    const dy = Math.round(Math.abs(a.y - b.y));
    if (dy > 1) {
      lines.push({ x1: aMidX, y1: Math.min(a.y, b.y), x2: aMidX, y2: Math.max(a.y, b.y), label: `${dy}` });
    }
  }

  return lines;
}

const HANDLE_CURSORS: Record<HandleId, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
  rotate: 'grab',
};

function cursorForRotatedHandle(handle: HandleId, rotationDeg: number): string {
  if (handle === 'rotate') return 'grab';
  const order: HandleId[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
  const idx = order.indexOf(handle);
  if (idx < 0) return HANDLE_CURSORS[handle];
  const step = Math.round((((rotationDeg % 360) + 360) % 360) / 45);
  return HANDLE_CURSORS[order[(idx + step) % 8]];
}

export function getSelectionHandles(
  bounds: Bounds,
  rotationDeg: number,
  viewport: Viewport,
): HandleDescriptor[] {
  const center: Point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const rotOffsetWorld = 28 / viewport.zoom;

  const locals: { id: HandleId; p: Point }[] = [
    { id: 'nw', p: { x: bounds.x, y: bounds.y } },
    { id: 'n', p: { x: center.x, y: bounds.y } },
    { id: 'ne', p: { x: bounds.x + bounds.width, y: bounds.y } },
    { id: 'e', p: { x: bounds.x + bounds.width, y: center.y } },
    { id: 'se', p: { x: bounds.x + bounds.width, y: bounds.y + bounds.height } },
    { id: 's', p: { x: center.x, y: bounds.y + bounds.height } },
    { id: 'sw', p: { x: bounds.x, y: bounds.y + bounds.height } },
    { id: 'w', p: { x: bounds.x, y: center.y } },
    { id: 'rotate', p: { x: center.x, y: bounds.y - rotOffsetWorld } },
  ];

  return locals.map(({ id, p }) => {
    const world = rotatePoint(p, center, rotationDeg);
    return {
      id,
      world,
      screen: worldToScreen(world, viewport),
      cursor: cursorForRotatedHandle(id, rotationDeg),
    };
  });
}

export function uid(prefix = 's'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}
