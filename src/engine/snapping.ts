import { getRotatedAABB } from './coordinates';
import { Bounds, Point, Shape, SnapGuide, Viewport } from './types';

const SNAP_SCREEN_THRESHOLD_PX = 6;

interface SnapResult {
  snapDx: number;
  snapDy: number;
  guides: SnapGuide[];
}

export function computeMoveSnap(
  movingBox: Bounds,
  movingIds: Set<string>,
  allShapes: Shape[],
  viewport: Viewport,
): SnapResult {
  const threshold = SNAP_SCREEN_THRESHOLD_PX / viewport.zoom;
  const targets = allShapes.filter((s) => !movingIds.has(s.id) && !s.hidden && s.type !== 'frame');
  if (targets.length === 0) return { snapDx: 0, snapDy: 0, guides: [] };

  const mXs = [movingBox.x, movingBox.x + movingBox.width / 2, movingBox.x + movingBox.width];
  const mYs = [movingBox.y, movingBox.y + movingBox.height / 2, movingBox.y + movingBox.height];

  let bestDx: number | null = null;
  let bestXPos = 0;
  let bestXTargets: Bounds[] = [];

  let bestDy: number | null = null;
  let bestYPos = 0;
  let bestYTargets: Bounds[] = [];

  for (const target of targets) {
    const tb = getRotatedAABB(target);
    const tXs = [tb.x, tb.x + tb.width / 2, tb.x + tb.width];
    const tYs = [tb.y, tb.y + tb.height / 2, tb.y + tb.height];

    for (const mx of mXs) {
      for (const tx of tXs) {
        const delta = tx - mx;
        if (Math.abs(delta) <= threshold) {
          if (bestDx === null || Math.abs(delta) < Math.abs(bestDx) - 1e-4) {
            bestDx = delta;
            bestXPos = tx;
            bestXTargets = [tb];
          } else if (Math.abs(tx - bestXPos) <= 0.5) {
            bestXTargets.push(tb);
          }
        }
      }
    }

    for (const my of mYs) {
      for (const ty of tYs) {
        const delta = ty - my;
        if (Math.abs(delta) <= threshold) {
          if (bestDy === null || Math.abs(delta) < Math.abs(bestDy) - 1e-4) {
            bestDy = delta;
            bestYPos = ty;
            bestYTargets = [tb];
          } else if (Math.abs(ty - bestYPos) <= 0.5) {
            bestYTargets.push(tb);
          }
        }
      }
    }
  }

  const guides: SnapGuide[] = [];
  const ext = 20 / viewport.zoom;

  if (bestDx !== null) {
    const snappedTop = movingBox.y + (bestDy ?? 0);
    const snappedBot = snappedTop + movingBox.height;
    let minY = snappedTop;
    let maxY = snappedBot;
    const ticks: Point[] = [
      { x: bestXPos, y: snappedTop },
      { x: bestXPos, y: snappedBot },
    ];
    let gapLabel: string | undefined;
    for (const tb of bestXTargets) {
      minY = Math.min(minY, tb.y);
      maxY = Math.max(maxY, tb.y + tb.height);
      ticks.push({ x: bestXPos, y: tb.y }, { x: bestXPos, y: tb.y + tb.height });
      const vGap =
        snappedBot < tb.y
          ? Math.round(tb.y - snappedBot)
          : tb.y + tb.height < snappedTop
          ? Math.round(snappedTop - (tb.y + tb.height))
          : 0;
      if (vGap > 4) gapLabel = `${vGap}`;
    }
    guides.push({
      axis: 'x',
      position: bestXPos,
      start: minY - ext,
      end: maxY + ext,
      ticks,
      label: gapLabel,
    });
  }

  if (bestDy !== null) {
    const snappedLeft = movingBox.x + (bestDx ?? 0);
    const snappedRight = snappedLeft + movingBox.width;
    let minX = snappedLeft;
    let maxX = snappedRight;
    const ticks: Point[] = [
      { x: snappedLeft, y: bestYPos },
      { x: snappedRight, y: bestYPos },
    ];
    let gapLabel: string | undefined;
    for (const tb of bestYTargets) {
      minX = Math.min(minX, tb.x);
      maxX = Math.max(maxX, tb.x + tb.width);
      ticks.push({ x: tb.x, y: bestYPos }, { x: tb.x + tb.width, y: bestYPos });
      const hGap =
        snappedRight < tb.x
          ? Math.round(tb.x - snappedRight)
          : tb.x + tb.width < snappedLeft
          ? Math.round(snappedLeft - (tb.x + tb.width))
          : 0;
      if (hGap > 4) gapLabel = `${hGap}`;
    }
    guides.push({
      axis: 'y',
      position: bestYPos,
      start: minX - ext,
      end: maxX + ext,
      ticks,
      label: gapLabel,
    });
  }

  return { snapDx: bestDx ?? 0, snapDy: bestDy ?? 0, guides };
}

export function computeResizeSnap(
  box: Bounds,
  handle: string,
  movingIds: Set<string>,
  allShapes: Shape[],
  viewport: Viewport,
): { box: Bounds; guides: SnapGuide[] } {
  const threshold = SNAP_SCREEN_THRESHOLD_PX / viewport.zoom;
  const targets = allShapes.filter((s) => !movingIds.has(s.id) && !s.hidden && s.type !== 'frame');
  if (targets.length === 0) return { box, guides: [] };

  const next = { ...box };
  const guides: SnapGuide[] = [];
  const ext = 20 / viewport.zoom;

  const snapLeft = handle.includes('w');
  const snapRight = handle.includes('e');
  const snapTop = handle.includes('n');
  const snapBottom = handle.includes('s');

  if (snapLeft || snapRight) {
    const edgeVal = snapLeft ? box.x : box.x + box.width;
    let bestDelta: number | null = null;
    let bestPos = 0;
    let matchedBox: Bounds | null = null;
    for (const t of targets) {
      const tb = getRotatedAABB(t);
      for (const tx of [tb.x, tb.x + tb.width / 2, tb.x + tb.width]) {
        const d = tx - edgeVal;
        if (Math.abs(d) <= threshold && (bestDelta === null || Math.abs(d) < Math.abs(bestDelta))) {
          bestDelta = d;
          bestPos = tx;
          matchedBox = tb;
        }
      }
    }
    if (bestDelta !== null && matchedBox) {
      if (snapLeft) {
        const right = box.x + box.width;
        const w = Math.max(2, right - bestPos);
        next.x = right - w;
        next.width = w;
      } else {
        next.width = Math.max(2, bestPos - box.x);
      }
      guides.push({
        axis: 'x',
        position: bestPos,
        start: Math.min(next.y, matchedBox.y) - ext,
        end: Math.max(next.y + next.height, matchedBox.y + matchedBox.height) + ext,
        ticks: [{ x: bestPos, y: next.y }, { x: bestPos, y: matchedBox.y }],
      });
    }
  }

  if (snapTop || snapBottom) {
    const edgeVal = snapTop ? box.y : box.y + box.height;
    let bestDelta: number | null = null;
    let bestPos = 0;
    let matchedBox: Bounds | null = null;
    for (const t of targets) {
      const tb = getRotatedAABB(t);
      for (const ty of [tb.y, tb.y + tb.height / 2, tb.y + tb.height]) {
        const d = ty - edgeVal;
        if (Math.abs(d) <= threshold && (bestDelta === null || Math.abs(d) < Math.abs(bestDelta))) {
          bestDelta = d;
          bestPos = ty;
          matchedBox = tb;
        }
      }
    }
    if (bestDelta !== null && matchedBox) {
      if (snapTop) {
        const bot = box.y + box.height;
        const h = Math.max(2, bot - bestPos);
        next.y = bot - h;
        next.height = h;
      } else {
        next.height = Math.max(2, bestPos - box.y);
      }
      guides.push({
        axis: 'y',
        position: bestPos,
        start: Math.min(next.x, matchedBox.x) - ext,
        end: Math.max(next.x + next.width, matchedBox.x + matchedBox.width) + ext,
        ticks: [{ x: next.x, y: bestPos }, { x: matchedBox.x, y: bestPos }],
      });
    }
  }

  return { box: next, guides };
}
