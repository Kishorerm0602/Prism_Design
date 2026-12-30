import { create } from 'zustand';
import {
  clampZoom,
  getGroupBounds,
  getRotatedAABB,
  MIN_SHAPE_SIZE,
  uid,
  zoomAtScreenPoint,
} from '@/src/engine/coordinates';
import { buildShowcaseScene, buildStressTestBatch } from '@/src/engine/exporters';
import { SpatialGridIndex } from '@/src/engine/spatialIndex';
import {
  Command,
  Connector,
  Point,
  RenderStats,
  Shape,
  ShapeType,
  Tool,
  Viewport,
} from '@/src/engine/types';
import { loadPrismState, savePrismState } from '@/src/persistence/prismDb';

export const spatialIndex = new SpatialGridIndex();

/** Shared mutable refs updated inside the rAF render loop to avoid React churn at 60fps. */
export const latestRenderStatsRef: { current: RenderStats } = {
  current: {
    totalShapes: 0,
    drawnShapes: 0,
    culledShapes: 0,
    activeCells: 0,
    connectorsCount: 0,
    frameTimeMs: 0,
    zoomPct: 100,
  },
};

export const cursorWorldRef: { current: Point | null } = { current: null };

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

const DEFAULT_VIEWPORT: Viewport = { panX: 0, panY: 0, zoom: 1 };

const DEFAULT_STYLE: Record<ShapeType, { fill: string; stroke: string; strokeWidth: number }> = {
  rectangle: { fill: '#FFFFFF', stroke: '#1C1C1E', strokeWidth: 2 },
  ellipse: { fill: '#EEF0FF', stroke: '#5B5BF6', strokeWidth: 2 },
  diamond: { fill: '#FEF3C7', stroke: '#F59E0B', strokeWidth: 2 },
  line: { fill: 'transparent', stroke: '#1C1C1E', strokeWidth: 2 },
  text: { fill: '#1C1C1E', stroke: '#1C1C1E', strokeWidth: 0 },
  frame: { fill: '#FFFFFF', stroke: '#E4E4E2', strokeWidth: 1.5 },
};

interface PrismStore {
  ready: boolean;
  darkMode: boolean;
  showGrid: boolean;
  showMinimap: boolean;
  showRulers: boolean;
  xrayEnabled: boolean;
  commandPaletteOpen: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  tool: Tool;
  viewport: Viewport;
  shapes: Shape[];
  connectors: Connector[];
  selectedIds: string[];
  selectedConnectorId: string | null;
  editingShapeId: string | null;
  saveStatus: 'saved' | 'saving';
  fitRequestToken: number;

  undoStack: Command[];
  redoStack: Command[];

  // Lifecycle & Persistence
  init: () => Promise<void>;
  schedulePersist: () => void;
  setDarkMode: (dark: boolean) => void;
  toggleGrid: () => void;
  toggleMinimap: () => void;
  toggleRulers: () => void;
  toggleXRay: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleLeft: () => void;
  toggleRight: () => void;

  // Tool & Viewport
  setTool: (tool: Tool) => void;
  setViewport: (vp: Viewport) => void;
  zoomAt: (factor: number, anchor: Point) => void;
  zoomToFit: (canvasW: number, canvasH: number) => void;
  resetZoom: (canvasW: number, canvasH: number) => void;
  requestFit: () => void;

  // Selection
  setSelection: (ids: string[]) => void;
  selectConnector: (id: string | null) => void;
  cycleSelection: (reverse?: boolean) => void;
  setEditingShapeId: (id: string | null) => void;
  expandGroupIds: (ids: string[]) => string[];

  // Command Execution
  runCommand: (cmd: Command) => void;
  undo: () => void;
  redo: () => void;

  // Shape Actions
  createShape: (shape: Shape) => void;
  commitShapeSnapshots: (label: string, before: Shape[], after: Shape[]) => void;
  applyLiveShapes: (nextShapes: Shape[]) => void;
  updateSelectedProps: (patch: Partial<Shape>) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  nudgeSelected: (dx: number, dy: number) => void;
  reorderLayer: (draggedId: string, targetId: string) => void;
  toggleLocked: (id: string) => void;
  toggleHidden: (id: string) => void;
  groupSelected: () => void;
  ungroupSelected: () => void;
  alignSelected: (mode: AlignMode) => void;
  distributeSelected: (axis: 'h' | 'v') => void;

  // Connector Actions
  addConnector: (connector: Connector) => void;
  updateConnector: (id: string, patch: Partial<Connector>) => void;
  deleteConnector: (id: string) => void;

  // Scene Actions
  loadShowcaseScene: () => void;
  addStressTestBatch: (count?: number) => void;
  importScene: (shapes: Shape[], connectors: Connector[]) => void;
  clearCanvas: () => void;
  nextZIndex: () => number;
  getDefaultStyle: (type: ShapeType) => { fill: string; stroke: string; strokeWidth: number };
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
const MAX_HISTORY = 120;

function syncSpatialIndex(shapes: Shape[]) {
  spatialIndex.rebuild(shapes);
}

function cloneShapes(list: Shape[]): Shape[] {
  return list.map((s) => ({ ...s }));
}

function cloneConnectors(list: Connector[]): Connector[] {
  return list.map((c) => ({ ...c }));
}

export const usePrismStore = create<PrismStore>((set, get) => ({
  ready: false,
  darkMode: false,
  showGrid: true,
  showMinimap: true,
  showRulers: false,
  xrayEnabled: false,
  commandPaletteOpen: false,
  leftOpen: true,
  rightOpen: true,
  tool: 'select',
  viewport: DEFAULT_VIEWPORT,
  shapes: [],
  connectors: [],
  selectedIds: [],
  selectedConnectorId: null,
  editingShapeId: null,
  saveStatus: 'saved',
  fitRequestToken: 0,
  undoStack: [],
  redoStack: [],

  init: async () => {
    const savedDark = localStorage.getItem('prism_theme') === 'dark';
    document.documentElement.classList.toggle('dark', savedDark);

    const saved = await loadPrismState();
    const shapes = saved?.shapes ?? [];
    const shapeIds = new Set(shapes.map((s) => s.id));
    const connectors: Connector[] = [];
    if (saved?.connectors) {
      for (const c of saved.connectors) {
        if (c && shapeIds.has(c.sourceId) && shapeIds.has(c.targetId)) {
          connectors.push(c);
        }
      }
    }
    const viewport = saved?.viewport
      ? {
          panX: saved.viewport.panX,
          panY: saved.viewport.panY,
          zoom: clampZoom(saved.viewport.zoom),
        }
      : {
          panX: Math.round(window.innerWidth / 2),
          panY: Math.round(window.innerHeight / 2),
          zoom: 1,
        };

    syncSpatialIndex(shapes);
    set({
      ready: true,
      darkMode: savedDark,
      shapes,
      connectors,
      viewport,
      saveStatus: 'saved',
    });
  },

  schedulePersist: () => {
    set({ saveStatus: 'saving' });
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(async () => {
      const { shapes, connectors, viewport } = get();
      await savePrismState({ shapes, connectors, viewport, updatedAt: Date.now() });
      set({ saveStatus: 'saved' });
    }, 400);
  },

  setDarkMode: (dark) => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('prism_theme', dark ? 'dark' : 'light');
    set({ darkMode: dark });
  },

  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleMinimap: () => set((s) => ({ showMinimap: !s.showMinimap })),
  toggleRulers: () => set((s) => ({ showRulers: !s.showRulers })),
  toggleXRay: () => set((s) => ({ xrayEnabled: !s.xrayEnabled })),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  toggleLeft: () => set((s) => ({ leftOpen: !s.leftOpen })),
  toggleRight: () => set((s) => ({ rightOpen: !s.rightOpen })),

  setTool: (tool) => set({ tool, editingShapeId: null }),

  setViewport: (vp) => {
    set({
      viewport: {
        panX: vp.panX,
        panY: vp.panY,
        zoom: clampZoom(vp.zoom),
      },
    });
    get().schedulePersist();
  },

  zoomAt: (factor, anchor) => {
    const next = zoomAtScreenPoint(get().viewport, get().viewport.zoom * factor, anchor);
    get().setViewport(next);
  },

  zoomToFit: (canvasW, canvasH) => {
    const visible = get().shapes.filter((s) => !s.hidden);
    if (visible.length === 0) {
      get().setViewport({ panX: canvasW / 2, panY: canvasH / 2, zoom: 1 });
      return;
    }
    const bounds = getGroupBounds(visible);
    if (!bounds) return;
    const pad = 90;
    const zoom = clampZoom(
      Math.min(
        (canvasW - pad * 2) / Math.max(bounds.width, 1),
        (canvasH - pad * 2) / Math.max(bounds.height, 1),
      ),
    );
    const panX = canvasW / 2 - (bounds.x + bounds.width / 2) * zoom;
    const panY = canvasH / 2 - (bounds.y + bounds.height / 2) * zoom;
    get().setViewport({ panX, panY, zoom });
  },

  resetZoom: (canvasW, canvasH) => {
    get().setViewport(zoomAtScreenPoint(get().viewport, 1, { x: canvasW / 2, y: canvasH / 2 }));
  },

  requestFit: () => set((s) => ({ fitRequestToken: s.fitRequestToken + 1 })),

  expandGroupIds: (ids) => {
    const { shapes } = get();
    const groups = new Set<string>();
    const out = new Set<string>(ids);
    for (const s of shapes) {
      if (out.has(s.id) && s.groupId) groups.add(s.groupId);
    }
    if (groups.size > 0) {
      for (const s of shapes) {
        if (s.groupId && groups.has(s.groupId) && !s.hidden) out.add(s.id);
      }
    }
    return Array.from(out);
  },

  setSelection: (ids) =>
    set({
      selectedIds: ids,
      selectedConnectorId: ids.length > 0 ? null : get().selectedConnectorId,
    }),

  selectConnector: (id) =>
    set({
      selectedConnectorId: id,
      selectedIds: id ? [] : get().selectedIds,
      editingShapeId: null,
    }),

  cycleSelection: (reverse = false) => {
    const { shapes, selectedIds } = get();
    const visible = shapes.filter((s) => !s.hidden);
    if (visible.length === 0) return;
    const sorted = [...visible].sort((a, b) => a.zIndex - b.zIndex);
    const currIdx = sorted.findIndex((s) => s.id === selectedIds[0]);
    const nextIdx =
      currIdx < 0 ? 0 : (currIdx + (reverse ? -1 : 1) + sorted.length) % sorted.length;
    set({
      selectedIds: [sorted[nextIdx].id],
      selectedConnectorId: null,
      editingShapeId: null,
    });
  },

  setEditingShapeId: (id) => set({ editingShapeId: id }),

  runCommand: (cmd) => {
    cmd.execute();
    set((s) => ({
      undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), cmd],
      redoStack: [],
    }));
    get().schedulePersist();
  },

  undo: () => {
    const { undoStack, redoStack } = get();
    if (undoStack.length === 0) return;
    const cmd = undoStack[undoStack.length - 1];
    cmd.undo();
    set({
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, cmd],
      editingShapeId: null,
    });
    get().schedulePersist();
  },

  redo: () => {
    const { undoStack, redoStack } = get();
    if (redoStack.length === 0) return;
    const cmd = redoStack[redoStack.length - 1];
    cmd.execute();
    set({
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, cmd],
      editingShapeId: null,
    });
    get().schedulePersist();
  },

  nextZIndex: () => {
    const { shapes } = get();
    if (shapes.length === 0) return 1;
    return Math.max(...shapes.map((s) => s.zIndex)) + 1;
  },

  getDefaultStyle: (type) => {
    const isDark = get().darkMode;
    const base = DEFAULT_STYLE[type];
    if (!isDark) return base;
    if (type === 'rectangle') return { fill: '#232328', stroke: '#F4F4F6', strokeWidth: 2 };
    if (type === 'ellipse')
      return { fill: 'rgba(115, 115, 255, 0.22)', stroke: '#7373FF', strokeWidth: 2 };
    if (type === 'diamond')
      return { fill: 'rgba(245, 158, 11, 0.22)', stroke: '#FBBF24', strokeWidth: 2 };
    if (type === 'frame') return { fill: '#1B1B20', stroke: '#34343B', strokeWidth: 1.5 };
    if (type === 'line') return { fill: 'transparent', stroke: '#F4F4F6', strokeWidth: 2 };
    return { fill: '#F4F4F6', stroke: '#F4F4F6', strokeWidth: 0 };
  },

  createShape: (shape) => {
    const clone = { ...shape };
    get().runCommand({
      id: uid('cmd'),
      label: `Create ${shape.type}`,
      execute: () => {
        const next = [...get().shapes.filter((s) => s.id !== clone.id), clone];
        syncSpatialIndex(next);
        set({ shapes: next, selectedIds: [clone.id], selectedConnectorId: null });
      },
      undo: () => {
        const next = get().shapes.filter((s) => s.id !== clone.id);
        syncSpatialIndex(next);
        set((s) => ({
          shapes: next,
          selectedIds: s.selectedIds.filter((id) => id !== clone.id),
        }));
      },
    });
  },

  applyLiveShapes: (nextShapes) => {
    syncSpatialIndex(nextShapes);
    set({ shapes: nextShapes });
  },

  commitShapeSnapshots: (label, before, after) => {
    const beforeCopy = cloneShapes(before);
    const afterCopy = cloneShapes(after);
    get().runCommand({
      id: uid('cmd'),
      label,
      execute: () => {
        syncSpatialIndex(afterCopy);
        set({ shapes: afterCopy });
      },
      undo: () => {
        syncSpatialIndex(beforeCopy);
        set({ shapes: beforeCopy });
      },
    });
  },

  updateSelectedProps: (patch) => {
    const { selectedIds, shapes } = get();
    if (selectedIds.length === 0) return;
    const before = cloneShapes(shapes);
    const idSet = new Set(selectedIds);
    const after = shapes.map((s) => {
      if (!idSet.has(s.id)) return s;
      const merged = { ...s, ...patch };
      if (merged.width < MIN_SHAPE_SIZE) merged.width = MIN_SHAPE_SIZE;
      if (merged.height < MIN_SHAPE_SIZE) merged.height = MIN_SHAPE_SIZE;
      return merged;
    });
    get().commitShapeSnapshots('Edit properties', before, after);
  },

  deleteSelected: () => {
    const { selectedIds, selectedConnectorId, shapes, connectors } = get();
    if (selectedConnectorId) {
      get().deleteConnector(selectedConnectorId);
      return;
    }
    if (selectedIds.length === 0) return;

    const delSet = new Set(selectedIds);
    const removedShapes = cloneShapes(shapes.filter((s) => delSet.has(s.id)));
    const removedConnectors = cloneConnectors(
      connectors.filter((c) => delSet.has(c.sourceId) || delSet.has(c.targetId)),
    );
    const removedConIds = new Set(removedConnectors.map((c) => c.id));
    const prevSelected = [...selectedIds];

    get().runCommand({
      id: uid('cmd'),
      label: `Delete ${removedShapes.length} shape${removedShapes.length > 1 ? 's' : ''}`,
      execute: () => {
        const nextShapes = get().shapes.filter((s) => !delSet.has(s.id));
        const nextConnectors = get().connectors.filter((c) => !removedConIds.has(c.id));
        syncSpatialIndex(nextShapes);
        set({
          shapes: nextShapes,
          connectors: nextConnectors,
          selectedIds: [],
          selectedConnectorId: null,
          editingShapeId: null,
        });
      },
      undo: () => {
        const nextShapes = [...get().shapes, ...removedShapes];
        const existingConIds = new Set(get().connectors.map((c) => c.id));
        const restoredCons = removedConnectors.filter((c) => !existingConIds.has(c.id));
        syncSpatialIndex(nextShapes);
        set({
          shapes: nextShapes,
          connectors: [...get().connectors, ...restoredCons],
          selectedIds: prevSelected,
        });
      },
    });
  },

  duplicateSelected: () => {
    const { selectedIds, shapes, connectors } = get();
    if (selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    let maxZ = get().nextZIndex();
    const idMap = new Map<string, string>();
    const groupMap = new Map<string, string>();

    const copies: Shape[] = [];
    for (const s of shapes) {
      if (!selSet.has(s.id)) continue;
      const newId = uid('s');
      idMap.set(s.id, newId);
      let nextGroup = s.groupId ?? null;
      if (nextGroup) {
        let mapped = groupMap.get(nextGroup);
        if (!mapped) {
          mapped = uid('grp');
          groupMap.set(nextGroup, mapped);
        }
        nextGroup = mapped;
      }
      copies.push({
        ...s,
        id: newId,
        x: s.x + 28,
        y: s.y + 28,
        zIndex: maxZ++,
        groupId: nextGroup,
        locked: false,
      });
    }

    const conCopies: Connector[] = [];
    for (const c of connectors) {
      const nextSrc = idMap.get(c.sourceId);
      const nextTgt = idMap.get(c.targetId);
      if (nextSrc && nextTgt) {
        conCopies.push({
          ...c,
          id: uid('con'),
          sourceId: nextSrc,
          targetId: nextTgt,
        });
      }
    }

    const copyIds = copies.map((c) => c.id);
    const conCopyIds = new Set(conCopies.map((c) => c.id));
    const prevSel = [...selectedIds];

    get().runCommand({
      id: uid('cmd'),
      label: 'Duplicate selection',
      execute: () => {
        const nextShapes = [...get().shapes, ...copies];
        syncSpatialIndex(nextShapes);
        set({
          shapes: nextShapes,
          connectors: [...get().connectors, ...conCopies],
          selectedIds: copyIds,
          selectedConnectorId: null,
        });
      },
      undo: () => {
        const rm = new Set(copyIds);
        const nextShapes = get().shapes.filter((s) => !rm.has(s.id));
        const nextConnectors = get().connectors.filter((c) => !conCopyIds.has(c.id));
        syncSpatialIndex(nextShapes);
        set({
          shapes: nextShapes,
          connectors: nextConnectors,
          selectedIds: prevSel,
        });
      },
    });
  },

  nudgeSelected: (dx, dy) => {
    const { selectedIds, shapes } = get();
    if (selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    const before = cloneShapes(shapes);
    let movedAny = false;
    const after = shapes.map((s) => {
      if (!selSet.has(s.id) || s.locked) return s;
      movedAny = true;
      return { ...s, x: s.x + dx, y: s.y + dy };
    });
    if (!movedAny) return;
    get().commitShapeSnapshots('Nudge', before, after);
  },

  reorderLayer: (draggedId, targetId) => {
    if (draggedId === targetId) return;
    const { shapes } = get();
    const desc = [...shapes].sort((a, b) => b.zIndex - a.zIndex);
    const fromIdx = desc.findIndex((s) => s.id === draggedId);
    const toIdx = desc.findIndex((s) => s.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const before = cloneShapes(shapes);
    const [moved] = desc.splice(fromIdx, 1);
    desc.splice(toIdx, 0, moved);

    const count = desc.length;
    const zMap = new Map<string, number>();
    desc.forEach((s, i) => zMap.set(s.id, count - i));
    const after = shapes.map((s) => ({ ...s, zIndex: zMap.get(s.id) ?? s.zIndex }));
    get().commitShapeSnapshots('Reorder layer', before, after);
  },

  toggleLocked: (id) => {
    const { shapes } = get();
    const before = cloneShapes(shapes);
    const after = shapes.map((s) => (s.id === id ? { ...s, locked: !s.locked } : s));
    get().commitShapeSnapshots('Toggle lock', before, after);
  },

  toggleHidden: (id) => {
    const { shapes, selectedIds } = get();
    const target = shapes.find((s) => s.id === id);
    if (!target) return;
    const nextHidden = !target.hidden;
    const before = cloneShapes(shapes);
    const after = shapes.map((s) => (s.id === id ? { ...s, hidden: nextHidden } : s));
    get().commitShapeSnapshots(nextHidden ? 'Hide layer' : 'Show layer', before, after);
    if (nextHidden && selectedIds.includes(id)) {
      set({ selectedIds: selectedIds.filter((x) => x !== id) });
    }
  },

  groupSelected: () => {
    const { selectedIds, shapes } = get();
    if (selectedIds.length < 2) return;
    const gid = uid('grp');
    const selSet = new Set(selectedIds);
    const before = cloneShapes(shapes);
    const after = shapes.map((s) => (selSet.has(s.id) ? { ...s, groupId: gid } : s));
    get().commitShapeSnapshots('Group shapes', before, after);
  },

  ungroupSelected: () => {
    const { selectedIds, shapes } = get();
    if (selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    const before = cloneShapes(shapes);
    let changed = false;
    const after = shapes.map((s) => {
      if (selSet.has(s.id) && s.groupId) {
        changed = true;
        return { ...s, groupId: null };
      }
      return s;
    });
    if (!changed) return;
    get().commitShapeSnapshots('Ungroup shapes', before, after);
  },

  alignSelected: (mode) => {
    const { selectedIds, shapes } = get();
    const selSet = new Set(selectedIds);
    const targets = shapes.filter((s) => selSet.has(s.id) && !s.locked && !s.hidden);
    if (targets.length < 2) return;

    const aabbs = new Map(targets.map((s) => [s.id, getRotatedAABB(s)]));
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const b of aabbs.values()) {
      if (b.x < minX) minX = b.x;
      if (b.x + b.width > maxX) maxX = b.x + b.width;
      if (b.y < minY) minY = b.y;
      if (b.y + b.height > maxY) maxY = b.y + b.height;
    }
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    const before = cloneShapes(shapes);
    const after = shapes.map((s) => {
      const b = aabbs.get(s.id);
      if (!b) return s;
      let dx = 0;
      let dy = 0;
      if (mode === 'left') dx = minX - b.x;
      else if (mode === 'center') dx = midX - (b.x + b.width / 2);
      else if (mode === 'right') dx = maxX - (b.x + b.width);
      else if (mode === 'top') dy = minY - b.y;
      else if (mode === 'middle') dy = midY - (b.y + b.height / 2);
      else if (mode === 'bottom') dy = maxY - (b.y + b.height);
      return { ...s, x: s.x + dx, y: s.y + dy };
    });
    get().commitShapeSnapshots(`Align ${mode}`, before, after);
  },

  distributeSelected: (axis) => {
    const { selectedIds, shapes } = get();
    const selSet = new Set(selectedIds);
    const targets = shapes.filter((s) => selSet.has(s.id) && !s.locked && !s.hidden);
    if (targets.length < 3) return;

    const items = targets.map((s) => ({ shape: s, box: getRotatedAABB(s) }));
    if (axis === 'h') items.sort((a, b) => a.box.x - b.box.x);
    else items.sort((a, b) => a.box.y - b.box.y);

    const first = items[0].box;
    const last = items[items.length - 1].box;
    const deltas = new Map<string, Point>();

    if (axis === 'h') {
      const totalSpan = last.x + last.width - first.x;
      const totalItemW = items.reduce((acc, it) => acc + it.box.width, 0);
      const gap = (totalSpan - totalItemW) / (items.length - 1);
      let cursor = first.x;
      for (const it of items) {
        deltas.set(it.shape.id, { x: cursor - it.box.x, y: 0 });
        cursor += it.box.width + gap;
      }
    } else {
      const totalSpan = last.y + last.height - first.y;
      const totalItemH = items.reduce((acc, it) => acc + it.box.height, 0);
      const gap = (totalSpan - totalItemH) / (items.length - 1);
      let cursor = first.y;
      for (const it of items) {
        deltas.set(it.shape.id, { x: 0, y: cursor - it.box.y });
        cursor += it.box.height + gap;
      }
    }

    const before = cloneShapes(shapes);
    const after = shapes.map((s) => {
      const d = deltas.get(s.id);
      return d ? { ...s, x: s.x + d.x, y: s.y + d.y } : s;
    });
    get().commitShapeSnapshots(`Distribute ${axis === 'h' ? 'horizontally' : 'vertically'}`, before, after);
  },

  addConnector: (connector) => {
    const clone = { ...connector };
    get().runCommand({
      id: uid('cmd'),
      label: 'Create connector',
      execute: () => {
        set((s) => ({
          connectors: [...s.connectors.filter((c) => c.id !== clone.id), clone],
          selectedConnectorId: clone.id,
          selectedIds: [],
        }));
      },
      undo: () => {
        set((s) => ({
          connectors: s.connectors.filter((c) => c.id !== clone.id),
          selectedConnectorId: s.selectedConnectorId === clone.id ? null : s.selectedConnectorId,
        }));
      },
    });
  },

  updateConnector: (id, patch) => {
    const { connectors } = get();
    const before = cloneConnectors(connectors);
    const after = connectors.map((c) => (c.id === id ? { ...c, ...patch } : c));
    get().runCommand({
      id: uid('cmd'),
      label: 'Edit connector',
      execute: () => set({ connectors: after }),
      undo: () => set({ connectors: before }),
    });
  },

  deleteConnector: (id) => {
    const { connectors } = get();
    const target = connectors.find((c) => c.id === id);
    if (!target) return;
    const copy = { ...target };
    get().runCommand({
      id: uid('cmd'),
      label: 'Delete connector',
      execute: () => {
        set((s) => ({
          connectors: s.connectors.filter((c) => c.id !== id),
          selectedConnectorId: s.selectedConnectorId === id ? null : s.selectedConnectorId,
        }));
      },
      undo: () => {
        set((s) => ({
          connectors: [...s.connectors.filter((c) => c.id !== id), copy],
          selectedConnectorId: id,
        }));
      },
    });
  },

  loadShowcaseScene: () => {
    const beforeShapes = cloneShapes(get().shapes);
    const beforeCons = cloneConnectors(get().connectors);
    const scene = buildShowcaseScene();
    const afterShapes = cloneShapes(scene.shapes);
    const afterCons = cloneConnectors(scene.connectors);

    get().runCommand({
      id: uid('cmd'),
      label: 'Load Showcase Scene',
      execute: () => {
        syncSpatialIndex(afterShapes);
        set((s) => ({
          shapes: afterShapes,
          connectors: afterCons,
          selectedIds: [],
          selectedConnectorId: null,
          editingShapeId: null,
          fitRequestToken: s.fitRequestToken + 1,
        }));
      },
      undo: () => {
        syncSpatialIndex(beforeShapes);
        set({
          shapes: beforeShapes,
          connectors: beforeCons,
          selectedIds: [],
          selectedConnectorId: null,
        });
      },
    });
  },

  addStressTestBatch: (count = 250) => {
    const beforeShapes = cloneShapes(get().shapes);
    const batch = buildStressTestBatch(get().nextZIndex(), count);
    const afterShapes = [...beforeShapes, ...batch];
    get().runCommand({
      id: uid('cmd'),
      label: `Add ${count} benchmark shapes`,
      execute: () => {
        syncSpatialIndex(afterShapes);
        set((s) => ({
          shapes: afterShapes,
          selectedIds: [],
          selectedConnectorId: null,
          xrayEnabled: true,
          fitRequestToken: s.fitRequestToken + 1,
        }));
      },
      undo: () => {
        syncSpatialIndex(beforeShapes);
        set({ shapes: beforeShapes });
      },
    });
  },

  importScene: (nextShapesRaw, nextConsRaw) => {
    const beforeShapes = cloneShapes(get().shapes);
    const beforeCons = cloneConnectors(get().connectors);
    const afterShapes = cloneShapes(nextShapesRaw);
    const afterCons = cloneConnectors(nextConsRaw);
    get().runCommand({
      id: uid('cmd'),
      label: 'Import scene JSON',
      execute: () => {
        syncSpatialIndex(afterShapes);
        set((s) => ({
          shapes: afterShapes,
          connectors: afterCons,
          selectedIds: [],
          selectedConnectorId: null,
          editingShapeId: null,
          fitRequestToken: s.fitRequestToken + 1,
        }));
      },
      undo: () => {
        syncSpatialIndex(beforeShapes);
        set({
          shapes: beforeShapes,
          connectors: beforeCons,
          selectedIds: [],
          selectedConnectorId: null,
        });
      },
    });
  },

  clearCanvas: () => {
    const { shapes, connectors } = get();
    if (shapes.length === 0 && connectors.length === 0) return;
    const beforeShapes = cloneShapes(shapes);
    const beforeCons = cloneConnectors(connectors);
    get().runCommand({
      id: uid('cmd'),
      label: 'Clear canvas',
      execute: () => {
        syncSpatialIndex([]);
        set({
          shapes: [],
          connectors: [],
          selectedIds: [],
          selectedConnectorId: null,
          editingShapeId: null,
        });
      },
      undo: () => {
        syncSpatialIndex(beforeShapes);
        set({ shapes: beforeShapes, connectors: beforeCons });
      },
    });
  },
}));
