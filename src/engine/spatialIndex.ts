import {
  boundsIntersect,
  getAnchorPoint,
  getConnectorGeometry,
  getLineEndpoints,
  getRotatedAABB,
  getSelectionHandles,
  getShapeCenter,
  rotatePoint,
  worldToScreen,
} from './coordinates';
import { AnchorSide, Bounds, Connector, HandleId, Point, Shape, Viewport } from './types';

export const SPATIAL_CELL_SIZE = 256;

export interface SpatialCellDebug {
  cx: number;
  cy: number;
  x: number;
  y: number;
  size: number;
  count: number;
}

/**
 * Spatial Hash Grid Index (world-space bucketing).
 * Exposes occupied cells directly to the Engine X-Ray overlay for live visual inspection.
 */
export class SpatialGridIndex {
  private cells = new Map<string, Set<string>>();
  private byId = new Map<string, Shape>();

  rebuild(shapes: Shape[]): void {
    this.cells.clear();
    this.byId.clear();
    for (const shape of shapes) {
      if (shape.hidden) continue;
      this.insert(shape);
    }
  }

  private insert(shape: Shape): void {
    this.byId.set(shape.id, shape);
    const aabb = getRotatedAABB(shape);
    const x0 = Math.floor(aabb.x / SPATIAL_CELL_SIZE);
    const y0 = Math.floor(aabb.y / SPATIAL_CELL_SIZE);
    const x1 = Math.floor((aabb.x + aabb.width) / SPATIAL_CELL_SIZE);
    const y1 = Math.floor((aabb.y + aabb.height) / SPATIAL_CELL_SIZE);

    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = `${cx},${cy}`;
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = new Set();
          this.cells.set(key, bucket);
        }
        bucket.add(shape.id);
      }
    }
  }

  queryPoint(worldPt: Point, paddingWorld = 0): Shape[] {
    return this.queryRect({
      x: worldPt.x - paddingWorld,
      y: worldPt.y - paddingWorld,
      width: paddingWorld * 2,
      height: paddingWorld * 2,
    });
  }

  queryRect(rect: Bounds): Shape[] {
    const x0 = Math.floor(rect.x / SPATIAL_CELL_SIZE);
    const y0 = Math.floor(rect.y / SPATIAL_CELL_SIZE);
    const x1 = Math.floor((rect.x + rect.width) / SPATIAL_CELL_SIZE);
    const y1 = Math.floor((rect.y + rect.height) / SPATIAL_CELL_SIZE);

    const seen = new Set<string>();
    const results: Shape[] = [];
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = this.cells.get(`${cx},${cy}`);
        if (!bucket) continue;
        for (const id of bucket) {
          if (seen.has(id)) continue;
          seen.add(id);
          const shape = this.byId.get(id);
          if (shape && !shape.hidden) results.push(shape);
        }
      }
    }
    return results;
  }

  getOccupiedCells(): SpatialCellDebug[] {
    const out: SpatialCellDebug[] = [];
    for (const [key, bucket] of this.cells.entries()) {
      const [cxStr, cyStr] = key.split(',');
      const cx = Number(cxStr);
      const cy = Number(cyStr);
      out.push({
        cx,
        cy,
        x: cx * SPATIAL_CELL_SIZE,
        y: cy * SPATIAL_CELL_SIZE,
        size: SPATIAL_CELL_SIZE,
        count: bucket.size,
      });
    }
    return out;
  }

  get cellCount(): number {
    return this.cells.size;
  }
}

function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function evalCubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
    y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y,
  };
}

export function hitTestShape(shape: Shape, worldPt: Point, zoom: number): boolean {
  if (shape.hidden) return false;
  const screenTolerance = 6 / zoom;

  if (shape.type === 'line') {
    const { a, b } = getLineEndpoints(shape);
    const hitDist = Math.max(screenTolerance, shape.strokeWidth / 2 + 2 / zoom);
    return pointToSegmentDistance(worldPt, a, b) <= hitDist;
  }

  const center = getShapeCenter(shape);
  const local = shape.rotation ? rotatePoint(worldPt, center, -shape.rotation) : worldPt;
  const pad = Math.min(screenTolerance, 4 / zoom) + shape.strokeWidth / 2;

  if (shape.type === 'ellipse') {
    const rx = Math.max(1, shape.width / 2 + pad);
    const ry = Math.max(1, shape.height / 2 + pad);
    const dx = local.x - center.x;
    const dy = local.y - center.y;
    return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
  }

  if (shape.type === 'diamond') {
    const rx = Math.max(1, shape.width / 2 + pad);
    const ry = Math.max(1, shape.height / 2 + pad);
    return Math.abs(local.x - center.x) / rx + Math.abs(local.y - center.y) / ry <= 1;
  }

  return (
    local.x >= shape.x - pad &&
    local.x <= shape.x + shape.width + pad &&
    local.y >= shape.y - pad &&
    local.y <= shape.y + shape.height + pad
  );
}

export function hitTestTopShape(
  spatialIndex: SpatialGridIndex,
  worldPt: Point,
  viewport: Viewport,
  ignoreLocked = false,
): Shape | null {
  const pad = 8 / viewport.zoom;
  const candidates = spatialIndex.queryPoint(worldPt, pad);
  if (candidates.length === 0) return null;

  // Prefer non-frame items over enclosing frames unless click misses inner objects
  candidates.sort((a, b) => {
    const af = a.type === 'frame' ? -1 : 0;
    const bf = b.type === 'frame' ? -1 : 0;
    if (af !== bf) return bf - af;
    return b.zIndex - a.zIndex;
  });

  for (const shape of candidates) {
    if (ignoreLocked && shape.locked) continue;
    if (hitTestShape(shape, worldPt, viewport.zoom)) {
      return shape;
    }
  }
  return null;
}

export function hitTestMarquee(
  spatialIndex: SpatialGridIndex,
  marqueeWorld: Bounds,
): Shape[] {
  return spatialIndex
    .queryRect(marqueeWorld)
    .filter((s) => !s.hidden && !s.locked && s.type !== 'frame' && boundsIntersect(getRotatedAABB(s), marqueeWorld));
}

export function hitTestHandles(
  bounds: Bounds,
  rotationDeg: number,
  screenPt: Point,
  viewport: Viewport,
): { id: HandleId; cursor: string } | null {
  const handles = getSelectionHandles(bounds, rotationDeg, viewport);
  for (const h of handles) {
    if (Math.hypot(screenPt.x - h.screen.x, screenPt.y - h.screen.y) <= 10) {
      return { id: h.id, cursor: h.cursor };
    }
  }
  return null;
}

export function hitTestAnchorPorts(
  shape: Shape,
  screenPt: Point,
  viewport: Viewport,
): AnchorSide | null {
  if (shape.hidden || shape.type === 'line' || shape.type === 'frame') return null;
  const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left'];
  const offsetPx = 14;
  for (const side of sides) {
    const wp = getAnchorPoint(shape, side);
    const sp = worldToScreen(wp, viewport);
    const ox = side === 'left' ? sp.x - offsetPx : side === 'right' ? sp.x + offsetPx : sp.x;
    const oy = side === 'top' ? sp.y - offsetPx : side === 'bottom' ? sp.y + offsetPx : sp.y;
    if (Math.hypot(screenPt.x - ox, screenPt.y - oy) <= 9) {
      return side;
    }
  }
  return null;
}

export function hitTestConnector(
  connectors: Connector[],
  shapesById: Map<string, Shape>,
  worldPt: Point,
  zoom: number,
): Connector | null {
  const tol = 8 / zoom;
  for (let i = connectors.length - 1; i >= 0; i--) {
    const con = connectors[i];
    const src = shapesById.get(con.sourceId);
    const tgt = shapesById.get(con.targetId);
    if (!src || !tgt || src.hidden || tgt.hidden) continue;
    const g = getConnectorGeometry(src, tgt, con);

    if (con.route === 'curved') {
      let prev = g.start;
      const steps = 20;
      for (let s = 1; s <= steps; s++) {
        const pt = evalCubic(g.start, g.c1, g.c2, g.end, s / steps);
        if (pointToSegmentDistance(worldPt, prev, pt) <= tol) return con;
        prev = pt;
      }
    } else {
      for (let s = 0; s < g.poly.length - 1; s++) {
        if (pointToSegmentDistance(worldPt, g.poly[s], g.poly[s + 1]) <= tol) return con;
      }
    }
  }
  return null;
}

export function isScreenPointInsideRotatedBounds(
  screenPt: Point,
  bounds: Bounds,
  rotationDeg: number,
  viewport: Viewport,
): boolean {
  const tl = worldToScreen({ x: bounds.x, y: bounds.y }, viewport);
  const br = worldToScreen({ x: bounds.x + bounds.width, y: bounds.y + bounds.height }, viewport);
  const center: Point = { x: (tl.x + br.x) / 2, y: (tl.y + br.y) / 2 };
  const local = rotationDeg ? rotatePoint(screenPt, center, -rotationDeg) : screenPt;
  return local.x >= tl.x && local.x <= br.x && local.y >= tl.y && local.y <= br.y;
}
