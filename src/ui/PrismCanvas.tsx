import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, Command as CommandIcon } from 'lucide-react';
import {
  clamp,
  computeMeasureLines,
  getAnchorPoint,
  getGroupBounds,
  getShapeCenter,
  MIN_SHAPE_SIZE,
  rotatePoint,
  screenToWorld,
  uid,
  worldToScreen,
} from '@/src/engine/coordinates';
import { readThemeFromCSS, renderPrismCanvas } from '@/src/engine/renderer';
import { computeMoveSnap, computeResizeSnap } from '@/src/engine/snapping';
import {
  hitTestAnchorPorts,
  hitTestConnector,
  hitTestHandles,
  hitTestMarquee,
  hitTestTopShape,
  isScreenPointInsideRotatedBounds,
} from '@/src/engine/spatialIndex';
import {
  AnchorSide,
  Bounds,
  HandleId,
  MeasureLine,
  Point,
  Shape,
  SnapGuide,
  Viewport,
} from '@/src/engine/types';
import {
  cursorWorldRef,
  latestRenderStatsRef,
  spatialIndex,
  usePrismStore,
} from '@/src/store/usePrismStore';

type CreateShapeType = 'rectangle' | 'ellipse' | 'diamond' | 'line' | 'frame';

type Interaction =
  | { mode: 'none' }
  | { mode: 'pan'; startScreen: Point; startViewport: Viewport }
  | { mode: 'marquee'; startWorld: Point; currentWorld: Point }
  | {
      mode: 'create';
      shapeType: CreateShapeType;
      startWorld: Point;
      currentWorld: Point;
    }
  | {
      mode: 'connect';
      sourceId: string;
      sourceAnchor: AnchorSide | 'auto';
      startWorld: Point;
      currentWorld: Point;
    }
  | {
      mode: 'move';
      startWorld: Point;
      initialShapes: Shape[];
      initialBox: Bounds;
      movingIds: Set<string>;
      moved: boolean;
    }
  | {
      mode: 'resize';
      handle: Exclude<HandleId, 'rotate'>;
      startWorld: Point;
      initialShapes: Shape[];
      initialBox: Bounds;
      targetIds: Set<string>;
      moved: boolean;
    }
  | {
      mode: 'rotate';
      centerWorld: Point;
      startAngleRad: number;
      initialShapes: Shape[];
      targetIds: Set<string>;
      moved: boolean;
    };

function defaultNameForType(t: CreateShapeType): string {
  if (t === 'rectangle') return 'Rectangle';
  if (t === 'ellipse') return 'Ellipse';
  if (t === 'diamond') return 'Decision';
  if (t === 'frame') return 'Frame';
  return 'Line';
}

export const PrismCanvas: React.FC<{
  containerSizeRef: React.MutableRefObject<{ width: number; height: number }>;
}> = ({ containerSizeRef }) => {
  const store = usePrismStore();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const dirtyRef = useRef(true);
  const rafRef = useRef<number | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const hoveredHandleRef = useRef<HandleId | null>(null);
  const showPortsForIdRef = useRef<string | null>(null);
  const draftShapeRef = useRef<Shape | null>(null);
  const draftConnectorRef = useRef<{ startWorld: Point; currentWorld: Point } | null>(null);
  const marqueeRef = useRef<Bounds | null>(null);
  const snapGuidesRef = useRef<SnapGuide[]>([]);
  const measureLinesRef = useRef<MeasureLine[]>([]);
  const rotatingAngleRef = useRef<number | null>(null);
  const interactionRef = useRef<Interaction>({ mode: 'none' });
  const spaceDownRef = useRef(false);
  const cancelEditRef = useRef(false);

  const [cursor, setCursor] = useState('default');
  const [inlineText, setInlineText] = useState('');

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
  }, []);

  const editingShape = store.editingShapeId
    ? store.shapes.find((s) => s.id === store.editingShapeId) || null
    : null;

  useEffect(() => {
    if (editingShape) {
      setInlineText(
        editingShape.type === 'frame'
          ? editingShape.name || editingShape.text || 'Frame'
          : editingShape.text ?? '',
      );
    }
  }, [editingShape?.id]);

  // Respond to fit requests (from Showcase / Stress Test / Import)
  useEffect(() => {
    if (store.fitRequestToken === 0) return;
    usePrismStore
      .getState()
      .zoomToFit(containerSizeRef.current.width, containerSizeRef.current.height);
  }, [store.fitRequestToken, containerSizeRef]);

  // Mark dirty whenever visual store state changes
  useEffect(() => {
    markDirty();
  }, [
    store.shapes,
    store.connectors,
    store.viewport,
    store.selectedIds,
    store.selectedConnectorId,
    store.darkMode,
    store.showGrid,
    store.xrayEnabled,
    store.editingShapeId,
    markDirty,
  ]);

  // Single ResizeObserver + dirty-flag requestAnimationFrame rendering pipeline
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;

    const resize = () => {
      const rect = wrapper.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      containerSizeRef.current = { width: w, height: h };
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      markDirty();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(wrapper);
    resize();

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tick = () => {
      if (dirtyRef.current) {
        dirtyRef.current = false;
        const s = usePrismStore.getState();
        const stats = renderPrismCanvas(ctx, {
          width: containerSizeRef.current.width,
          height: containerSizeRef.current.height,
          dpr: Math.min(window.devicePixelRatio || 1, 3),
          viewport: s.viewport,
          shapes: s.shapes,
          connectors: s.connectors,
          spatialIndex,
          selectedIds: s.selectedIds,
          selectedConnectorId: s.selectedConnectorId,
          hoveredId: hoveredIdRef.current,
          hoveredHandle: hoveredHandleRef.current,
          draftShape: draftShapeRef.current,
          draftConnector: draftConnectorRef.current,
          marqueeWorld: marqueeRef.current,
          snapGuides: snapGuidesRef.current,
          measureLines: measureLinesRef.current,
          showGrid: s.showGrid,
          xrayEnabled: s.xrayEnabled,
          showPortsForId: showPortsForIdRef.current,
          editingShapeId: s.editingShapeId,
          rotatingAngleReadout: rotatingAngleRef.current,
          theme: readThemeFromCSS(),
        });
        latestRenderStatsRef.current = stats;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      ro.disconnect();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [markDirty, containerSizeRef]);

  // Cursor-anchored wheel zoom & trackpad pan
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = wrapper.getBoundingClientRect();
      const anchor: Point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const s = usePrismStore.getState();

      if (e.ctrlKey || e.metaKey || (!e.shiftKey && Math.abs(e.deltaX) < Math.abs(e.deltaY) * 0.5)) {
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        s.zoomAt(factor, anchor);
      } else {
        s.setViewport({
          ...s.viewport,
          panX: s.viewport.panX - e.deltaX,
          panY: s.viewport.panY - e.deltaY,
        });
      }
    };

    wrapper.addEventListener('wheel', onWheel, { passive: false });
    return () => wrapper.removeEventListener('wheel', onWheel);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const inInput =
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
      const meta = e.metaKey || e.ctrlKey;
      const s = usePrismStore.getState();

      // Command palette works anywhere
      if (meta && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        s.setCommandPaletteOpen(!s.commandPaletteOpen);
        return;
      }

      if (s.commandPaletteOpen) return;

      if (e.code === 'Space' && !inInput) {
        e.preventDefault();
        if (!spaceDownRef.current) {
          spaceDownRef.current = true;
          setCursor('grab');
        }
        return;
      }

      if (inInput) return;

      if (meta && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (meta && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        s.redo();
        return;
      }
      if (meta && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        s.duplicateSelected();
        return;
      }
      if (meta && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.shiftKey) s.ungroupSelected();
        else s.groupSelected();
        return;
      }
      if (meta && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        s.setSelection(s.shapes.filter((sh) => !sh.hidden).map((sh) => sh.id));
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        s.deleteSelected();
        return;
      }
      if (e.key === 'Tab' && s.shapes.length > 0) {
        e.preventDefault();
        s.cycleSelection(e.shiftKey);
        return;
      }
      if (e.key === 'Enter' && s.selectedIds.length === 1) {
        const sel = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
        if (sel && sel.type !== 'line' && !sel.locked) {
          e.preventDefault();
          s.setEditingShapeId(sel.id);
        }
        return;
      }
      if (e.key === 'Escape') {
        interactionRef.current = { mode: 'none' };
        draftShapeRef.current = null;
        draftConnectorRef.current = null;
        marqueeRef.current = null;
        snapGuidesRef.current = [];
        measureLinesRef.current = [];
        rotatingAngleRef.current = null;
        s.setSelection([]);
        s.selectConnector(null);
        s.setEditingShapeId(null);
        s.setTool('select');
        markDirty();
        return;
      }

      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        s.nudgeSelected(-step, 0);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        s.nudgeSelected(step, 0);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        s.nudgeSelected(0, -step);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        s.nudgeSelected(0, step);
        return;
      }

      if (!meta) {
        const k = e.key.toLowerCase();
        if (k === 'x' && e.shiftKey) {
          s.toggleXRay();
        } else if (k === 'v') s.setTool('select');
        else if (k === 'r') s.setTool('rectangle');
        else if (k === 'o') s.setTool('ellipse');
        else if (k === 'd') s.setTool('diamond');
        else if (k === 'l') s.setTool('line');
        else if (k === 'a') s.setTool('connector');
        else if (k === 't') s.setTool('text');
        else if (k === 'f') s.setTool('frame');
        else if (k === 'h') s.setTool('pan');
        else if (k === '0')
          s.resetZoom(containerSizeRef.current.width, containerSizeRef.current.height);
        else if (k === '1')
          s.zoomToFit(containerSizeRef.current.width, containerSizeRef.current.height);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDownRef.current = false;
        setCursor(usePrismStore.getState().tool === 'pan' ? 'grab' : 'default');
      }
      if (e.key === 'Alt' && measureLinesRef.current.length > 0) {
        measureLinesRef.current = [];
        markDirty();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [markDirty, containerSizeRef]);

  const getLocalScreenPoint = (e: React.PointerEvent | React.MouseEvent): Point => {
    const rect = wrapperRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = usePrismStore.getState();
    const screenPt = getLocalScreenPoint(e);
    const worldPt = screenToWorld(screenPt, s.viewport);

    if (s.editingShapeId) {
      s.setEditingShapeId(null);
    }

    // Pan override (middle mouse, Pan tool, or Spacebar held)
    if (e.button === 1 || s.tool === 'pan' || spaceDownRef.current) {
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        mode: 'pan',
        startScreen: screenPt,
        startViewport: { ...s.viewport },
      };
      setCursor('grabbing');
      return;
    }

    // Smart Connector tool
    if (s.tool === 'connector') {
      const hit = hitTestTopShape(spatialIndex, worldPt, s.viewport);
      if (hit && hit.type !== 'line' && hit.type !== 'frame') {
        e.currentTarget.setPointerCapture(e.pointerId);
        const startPt = getShapeCenter(hit);
        interactionRef.current = {
          mode: 'connect',
          sourceId: hit.id,
          sourceAnchor: 'auto',
          startWorld: startPt,
          currentWorld: worldPt,
        };
        draftConnectorRef.current = { startWorld: startPt, currentWorld: worldPt };
        setCursor('crosshair');
        markDirty();
      }
      return;
    }

    // Shape creation tools
    if (
      s.tool === 'rectangle' ||
      s.tool === 'ellipse' ||
      s.tool === 'diamond' ||
      s.tool === 'line' ||
      s.tool === 'frame'
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        mode: 'create',
        shapeType: s.tool,
        startWorld: worldPt,
        currentWorld: worldPt,
      };
      const style = s.getDefaultStyle(s.tool);
      draftShapeRef.current = {
        id: 'draft',
        type: s.tool,
        x: worldPt.x,
        y: worldPt.y,
        width: MIN_SHAPE_SIZE,
        height: MIN_SHAPE_SIZE,
        rotation: 0,
        fill: style.fill,
        stroke: style.stroke,
        strokeWidth: style.strokeWidth,
        cornerRadius: s.tool === 'frame' ? 12 : s.tool === 'rectangle' ? 8 : undefined,
        zIndex: s.nextZIndex(),
        name: defaultNameForType(s.tool),
      };
      markDirty();
      return;
    }

    if (s.tool === 'text') {
      const style = s.getDefaultStyle('text');
      const id = uid('txt');
      s.createShape({
        id,
        type: 'text',
        x: Math.round(worldPt.x - 4),
        y: Math.round(worldPt.y - 12),
        width: 180,
        height: 36,
        rotation: 0,
        fill: style.fill,
        stroke: style.stroke,
        strokeWidth: 0,
        zIndex: s.nextZIndex(),
        text: 'Type here',
        fontSize: 22,
        name: 'Text',
      });
      s.setEditingShapeId(id);
      s.setTool('select');
      return;
    }

    // SELECT mode — 0. Check magnetic anchor ports first for instant drag-to-connect
    if (showPortsForIdRef.current) {
      const portOwner = s.shapes.find((sh) => sh.id === showPortsForIdRef.current);
      if (portOwner) {
        const portSide = hitTestAnchorPorts(portOwner, screenPt, s.viewport);
        if (portSide) {
          e.currentTarget.setPointerCapture(e.pointerId);
          const startWorld = getAnchorPoint(portOwner, portSide);
          interactionRef.current = {
            mode: 'connect',
            sourceId: portOwner.id,
            sourceAnchor: portSide,
            startWorld,
            currentWorld: worldPt,
          };
          draftConnectorRef.current = { startWorld, currentWorld: worldPt };
          setCursor('crosshair');
          markDirty();
          return;
        }
      }
    }

    // 1. Check active selection handles (screen-space priority)
    const selectedShapes = s.shapes.filter((sh) => s.selectedIds.includes(sh.id) && !sh.hidden);
    const allLocked = selectedShapes.length > 0 && selectedShapes.every((sh) => sh.locked);
    if (selectedShapes.length > 0 && !allLocked) {
      const groupBox = getGroupBounds(selectedShapes)!;
      const groupRot = selectedShapes.length === 1 ? selectedShapes[0].rotation : 0;
      const hitHandle = hitTestHandles(groupBox, groupRot, screenPt, s.viewport);

      if (hitHandle) {
        e.currentTarget.setPointerCapture(e.pointerId);
        const unlockedIds = new Set(selectedShapes.filter((sh) => !sh.locked).map((sh) => sh.id));
        const initialShapes = s.shapes.map((sh) => ({ ...sh }));

        if (hitHandle.id === 'rotate') {
          const centerWorld: Point = {
            x: groupBox.x + groupBox.width / 2,
            y: groupBox.y + groupBox.height / 2,
          };
          interactionRef.current = {
            mode: 'rotate',
            centerWorld,
            startAngleRad: Math.atan2(worldPt.y - centerWorld.y, worldPt.x - centerWorld.x),
            initialShapes,
            targetIds: unlockedIds,
            moved: false,
          };
          setCursor('grabbing');
          return;
        }

        interactionRef.current = {
          mode: 'resize',
          handle: hitHandle.id,
          startWorld: worldPt,
          initialShapes,
          initialBox: { ...groupBox },
          targetIds: unlockedIds,
          moved: false,
        };
        setCursor(hitHandle.cursor);
        return;
      }

      // 2. Clicking inside the current group bounding box starts moving the group
      if (
        selectedShapes.length > 1 &&
        !e.shiftKey &&
        isScreenPointInsideRotatedBounds(screenPt, groupBox, 0, s.viewport)
      ) {
        const unlockedIds = selectedShapes.filter((sh) => !sh.locked).map((sh) => sh.id);
        if (unlockedIds.length > 0) {
          e.currentTarget.setPointerCapture(e.pointerId);
          interactionRef.current = {
            mode: 'move',
            startWorld: worldPt,
            initialShapes: s.shapes.map((sh) => ({ ...sh })),
            initialBox: { ...groupBox },
            movingIds: new Set(unlockedIds),
            moved: false,
          };
          setCursor('move');
          return;
        }
      }
    }

    // 3. Hit-test shapes via Spatial Grid Index (topmost zIndex first, frames lowest)
    const hit = hitTestTopShape(spatialIndex, worldPt, s.viewport);
    if (hit) {
      const expanded = s.expandGroupIds([hit.id]);
      let nextSelected: string[];
      if (e.shiftKey) {
        const set = new Set(s.selectedIds);
        const alreadyAll = expanded.every((id) => set.has(id));
        if (alreadyAll) expanded.forEach((id) => set.delete(id));
        else expanded.forEach((id) => set.add(id));
        nextSelected = Array.from(set);
      } else if (s.selectedIds.includes(hit.id)) {
        nextSelected = s.selectedIds;
      } else {
        nextSelected = expanded;
      }
      s.setSelection(nextSelected);

      const movingShapes = s.shapes.filter((sh) => nextSelected.includes(sh.id) && !sh.locked);
      const groupBox = getGroupBounds(movingShapes);
      if (groupBox && movingShapes.length > 0) {
        e.currentTarget.setPointerCapture(e.pointerId);
        interactionRef.current = {
          mode: 'move',
          startWorld: worldPt,
          initialShapes: s.shapes.map((sh) => ({ ...sh })),
          initialBox: { ...groupBox },
          movingIds: new Set(movingShapes.map((sh) => sh.id)),
          moved: false,
        };
        setCursor('move');
      }
      markDirty();
      return;
    }

    // 4. Hit-test connectors if no shape hit
    const byId = new Map(s.shapes.map((sh) => [sh.id, sh]));
    const hitCon = hitTestConnector(s.connectors, byId, worldPt, s.viewport.zoom);
    if (hitCon) {
      s.selectConnector(hitCon.id);
      markDirty();
      return;
    }

    // 5. Empty canvas drag -> Marquee Selection
    if (!e.shiftKey) {
      s.setSelection([]);
      s.selectConnector(null);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    interactionRef.current = {
      mode: 'marquee',
      startWorld: worldPt,
      currentWorld: worldPt,
    };
    marqueeRef.current = { x: worldPt.x, y: worldPt.y, width: 0, height: 0 };
    markDirty();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = usePrismStore.getState();
    const screenPt = getLocalScreenPoint(e);
    const worldPt = screenToWorld(screenPt, s.viewport);
    cursorWorldRef.current = worldPt;

    const inter = interactionRef.current;

    if (inter.mode === 'none') {
      if (spaceDownRef.current || s.tool === 'pan') {
        setCursor('grab');
        return;
      }

      if (s.tool === 'connector') {
        const hitShape = hitTestTopShape(spatialIndex, worldPt, s.viewport);
        const portId =
          hitShape && hitShape.type !== 'line' && hitShape.type !== 'frame' ? hitShape.id : null;
        if (showPortsForIdRef.current !== portId) {
          showPortsForIdRef.current = portId;
          markDirty();
        }
        setCursor('crosshair');
        return;
      }

      if (s.tool !== 'select') {
        if (showPortsForIdRef.current) {
          showPortsForIdRef.current = null;
          markDirty();
        }
        setCursor(s.tool === 'text' ? 'text' : 'crosshair');
        return;
      }

      // Check port hover on currently visible ports first
      if (showPortsForIdRef.current) {
        const owner = s.shapes.find((sh) => sh.id === showPortsForIdRef.current);
        if (owner && hitTestAnchorPorts(owner, screenPt, s.viewport)) {
          setCursor('crosshair');
          return;
        }
      }

      const selectedShapes = s.shapes.filter((sh) => s.selectedIds.includes(sh.id) && !sh.hidden);
      const allLocked = selectedShapes.length > 0 && selectedShapes.every((sh) => sh.locked);
      let nextHandle: HandleId | null = null;
      if (selectedShapes.length > 0 && !allLocked) {
        const box = getGroupBounds(selectedShapes)!;
        const rot = selectedShapes.length === 1 ? selectedShapes[0].rotation : 0;
        const hitH = hitTestHandles(box, rot, screenPt, s.viewport);
        if (hitH) {
          nextHandle = hitH.id;
          setCursor(hitH.cursor);
        }
      }

      const hitShape = nextHandle ? null : hitTestTopShape(spatialIndex, worldPt, s.viewport);
      const nextHoveredId = hitShape?.id ?? null;

      // Show magnetic ports on hovered shape or single selected shape (if near it)
      let nextPortsId: string | null = null;
      if (hitShape && hitShape.type !== 'line' && hitShape.type !== 'frame' && !hitShape.locked) {
        nextPortsId = hitShape.id;
      } else if (
        selectedShapes.length === 1 &&
        selectedShapes[0].type !== 'line' &&
        selectedShapes[0].type !== 'frame' &&
        !selectedShapes[0].locked
      ) {
        const b = getGroupBounds(selectedShapes)!;
        const padded: Bounds = {
          x: b.x - 24 / s.viewport.zoom,
          y: b.y - 24 / s.viewport.zoom,
          width: b.width + 48 / s.viewport.zoom,
          height: b.height + 48 / s.viewport.zoom,
        };
        if (isScreenPointInsideRotatedBounds(screenPt, padded, selectedShapes[0].rotation, s.viewport)) {
          nextPortsId = selectedShapes[0].id;
        }
      }

      // Alt-hover Figma-style distance measurement lines
      let nextMeasure: MeasureLine[] = [];
      if (e.altKey && selectedShapes.length === 1 && hitShape && hitShape.id !== selectedShapes[0].id) {
        nextMeasure = computeMeasureLines(selectedShapes[0], hitShape);
      }

      if (!nextHandle) {
        const byId = new Map(s.shapes.map((sh) => [sh.id, sh]));
        const hitCon = !hitShape && hitTestConnector(s.connectors, byId, worldPt, s.viewport.zoom);
        setCursor(
          hitShape ? (hitShape.locked ? 'not-allowed' : 'move') : hitCon ? 'pointer' : 'default',
        );
      }

      const measureChanged =
        nextMeasure.length !== measureLinesRef.current.length ||
        (nextMeasure.length > 0 && nextMeasure[0].label !== measureLinesRef.current[0]?.label);

      if (
        hoveredIdRef.current !== nextHoveredId ||
        hoveredHandleRef.current !== nextHandle ||
        showPortsForIdRef.current !== nextPortsId ||
        measureChanged
      ) {
        hoveredIdRef.current = nextHoveredId;
        hoveredHandleRef.current = nextHandle;
        showPortsForIdRef.current = nextPortsId;
        measureLinesRef.current = nextMeasure;
        markDirty();
      }
      return;
    }

    if (inter.mode === 'pan') {
      s.setViewport({
        ...inter.startViewport,
        panX: inter.startViewport.panX + (screenPt.x - inter.startScreen.x),
        panY: inter.startViewport.panY + (screenPt.y - inter.startScreen.y),
      });
      return;
    }

    if (inter.mode === 'connect') {
      inter.currentWorld = worldPt;
      draftConnectorRef.current = { startWorld: inter.startWorld, currentWorld: worldPt };
      const hoverTarget = hitTestTopShape(spatialIndex, worldPt, s.viewport);
      showPortsForIdRef.current =
        hoverTarget &&
        hoverTarget.id !== inter.sourceId &&
        hoverTarget.type !== 'line' &&
        hoverTarget.type !== 'frame'
          ? hoverTarget.id
          : null;
      markDirty();
      return;
    }

    if (inter.mode === 'marquee') {
      inter.currentWorld = worldPt;
      const box: Bounds = {
        x: Math.min(inter.startWorld.x, worldPt.x),
        y: Math.min(inter.startWorld.y, worldPt.y),
        width: Math.abs(worldPt.x - inter.startWorld.x),
        height: Math.abs(worldPt.y - inter.startWorld.y),
      };
      marqueeRef.current = box;
      const hits = hitTestMarquee(spatialIndex, box);
      s.setSelection(hits.map((h) => h.id));
      markDirty();
      return;
    }

    if (inter.mode === 'create') {
      inter.currentWorld = worldPt;
      const rawDx = worldPt.x - inter.startWorld.x;
      const rawDy = worldPt.y - inter.startWorld.y;
      let x = Math.min(inter.startWorld.x, worldPt.x);
      let y = Math.min(inter.startWorld.y, worldPt.y);
      let w = Math.abs(rawDx);
      let h = Math.abs(rawDy);

      if (e.shiftKey && inter.shapeType !== 'line') {
        const sq = Math.max(w, h);
        w = sq;
        h = sq;
        if (rawDx < 0) x = inter.startWorld.x - sq;
        if (rawDy < 0) y = inter.startWorld.y - sq;
      }

      const style = s.getDefaultStyle(inter.shapeType);
      draftShapeRef.current = {
        id: 'draft',
        type: inter.shapeType,
        x,
        y,
        width: Math.max(MIN_SHAPE_SIZE, w),
        height: Math.max(MIN_SHAPE_SIZE, h),
        rotation: 0,
        fill: style.fill,
        stroke: style.stroke,
        strokeWidth: style.strokeWidth,
        cornerRadius: inter.shapeType === 'frame' ? 12 : inter.shapeType === 'rectangle' ? 8 : undefined,
        zIndex: s.nextZIndex(),
        name: defaultNameForType(inter.shapeType),
        lineFlipY: (rawDx >= 0 && rawDy < 0) || (rawDx < 0 && rawDy >= 0),
      };
      markDirty();
      return;
    }

    if (inter.mode === 'move') {
      let dx = worldPt.x - inter.startWorld.x;
      let dy = worldPt.y - inter.startWorld.y;

      const candidateBox: Bounds = {
        x: inter.initialBox.x + dx,
        y: inter.initialBox.y + dy,
        width: inter.initialBox.width,
        height: inter.initialBox.height,
      };

      if (!e.altKey) {
        const snap = computeMoveSnap(candidateBox, inter.movingIds, inter.initialShapes, s.viewport);
        dx += snap.snapDx;
        dy += snap.snapDy;
        snapGuidesRef.current = snap.guides;
      } else {
        snapGuidesRef.current = [];
      }

      inter.moved = true;
      const nextShapes = inter.initialShapes.map((sh) =>
        inter.movingIds.has(sh.id) ? { ...sh, x: sh.x + dx, y: sh.y + dy } : sh,
      );
      s.applyLiveShapes(nextShapes);
      markDirty();
      return;
    }

    if (inter.mode === 'resize') {
      const h = inter.handle;
      const init = inter.initialBox;
      let dx = worldPt.x - inter.startWorld.x;
      let dy = worldPt.y - inter.startWorld.y;

      const singleInit =
        inter.targetIds.size === 1
          ? inter.initialShapes.find((sh) => inter.targetIds.has(sh.id)) || null
          : null;

      // Project drag delta into unrotated local space when resizing a rotated single shape
      if (singleInit && singleInit.rotation) {
        const localDelta = rotatePoint({ x: dx, y: dy }, { x: 0, y: 0 }, -singleInit.rotation);
        dx = localDelta.x;
        dy = localDelta.y;
      }

      let nextBox: Bounds = { ...init };
      if (h.includes('e')) nextBox.width = Math.max(MIN_SHAPE_SIZE, init.width + dx);
      if (h.includes('s')) nextBox.height = Math.max(MIN_SHAPE_SIZE, init.height + dy);
      if (h.includes('w')) {
        const nw = Math.max(MIN_SHAPE_SIZE, init.width - dx);
        nextBox.x = init.x + (init.width - nw);
        nextBox.width = nw;
      }
      if (h.includes('n')) {
        const nh = Math.max(MIN_SHAPE_SIZE, init.height - dy);
        nextBox.y = init.y + (init.height - nh);
        nextBox.height = nh;
      }

      if (!e.altKey && (!singleInit || !singleInit.rotation)) {
        const snap = computeResizeSnap(nextBox, h, inter.targetIds, inter.initialShapes, s.viewport);
        nextBox = snap.box;
        snapGuidesRef.current = snap.guides;
      } else {
        snapGuidesRef.current = [];
      }

      if (e.shiftKey && h.length === 2 && init.height > 0 && init.width > 0) {
        const ratio = init.width / init.height;
        const proposedH = Math.max(MIN_SHAPE_SIZE, nextBox.width / ratio);
        if (h.includes('n')) nextBox.y = init.y + (init.height - proposedH);
        nextBox.height = proposedH;
      }

      const scaleX = nextBox.width / Math.max(init.width, MIN_SHAPE_SIZE);
      const scaleY = nextBox.height / Math.max(init.height, MIN_SHAPE_SIZE);

      inter.moved = true;
      const nextShapes = inter.initialShapes.map((sh) => {
        if (!inter.targetIds.has(sh.id)) return sh;
        if (inter.targetIds.size === 1) {
          return {
            ...sh,
            x: nextBox.x,
            y: nextBox.y,
            width: Math.max(MIN_SHAPE_SIZE, nextBox.width),
            height: Math.max(MIN_SHAPE_SIZE, nextBox.height),
          };
        }
        const relX = (sh.x - init.x) / Math.max(init.width, 1);
        const relY = (sh.y - init.y) / Math.max(init.height, 1);
        return {
          ...sh,
          x: nextBox.x + relX * nextBox.width,
          y: nextBox.y + relY * nextBox.height,
          width: Math.max(MIN_SHAPE_SIZE, sh.width * scaleX),
          height: Math.max(MIN_SHAPE_SIZE, sh.height * scaleY),
        };
      });

      s.applyLiveShapes(nextShapes);
      markDirty();
      return;
    }

    if (inter.mode === 'rotate') {
      const currentRad = Math.atan2(
        worldPt.y - inter.centerWorld.y,
        worldPt.x - inter.centerWorld.x,
      );
      let deltaDeg = ((currentRad - inter.startAngleRad) * 180) / Math.PI;
      if (e.shiftKey) {
        deltaDeg = Math.round(deltaDeg / 15) * 15;
      }

      inter.moved = true;
      const isSingle = inter.targetIds.size === 1;
      const nextShapes = inter.initialShapes.map((sh) => {
        if (!inter.targetIds.has(sh.id)) return sh;
        const nextRot = ((sh.rotation + deltaDeg) % 360 + 360) % 360;
        if (isSingle) {
          rotatingAngleRef.current = nextRot;
          return { ...sh, rotation: nextRot };
        }
        const oldCenter = getShapeCenter(sh);
        const orbitedCenter = rotatePoint(oldCenter, inter.centerWorld, deltaDeg);
        rotatingAngleRef.current = ((deltaDeg % 360) + 360) % 360;
        return {
          ...sh,
          x: orbitedCenter.x - sh.width / 2,
          y: orbitedCenter.y - sh.height / 2,
          rotation: nextRot,
        };
      });

      s.applyLiveShapes(nextShapes);
      markDirty();
    }
  };

  const handlePointerUp = () => {
    const s = usePrismStore.getState();
    const inter = interactionRef.current;

    if (inter.mode === 'connect') {
      const target = hitTestTopShape(spatialIndex, inter.currentWorld, s.viewport);
      if (
        target &&
        target.id !== inter.sourceId &&
        target.type !== 'line' &&
        target.type !== 'frame'
      ) {
        s.addConnector({
          id: uid('con'),
          sourceId: inter.sourceId,
          targetId: target.id,
          sourceAnchor: inter.sourceAnchor,
          targetAnchor: 'auto',
          route: 'curved',
          stroke: '#5B5BF6',
          strokeWidth: 2,
          strokeStyle: 'solid',
          arrowEnd: true,
        });
      }
      draftConnectorRef.current = null;
      if (s.tool === 'connector') s.setTool('select');
    } else if (inter.mode === 'create' && draftShapeRef.current) {
      const d = draftShapeRef.current;
      const isClick = d.width < 6 && d.height < 6;
      const defaultW =
        d.type === 'frame' ? 360 : d.type === 'diamond' ? 150 : 160;
      const defaultH =
        d.type === 'frame' ? 240 : d.type === 'diamond' ? 100 : d.type === 'line' ? 2 : 110;
      const shape: Shape = {
        ...d,
        id: uid(d.type[0]),
        width: isClick ? defaultW : d.width,
        height: isClick ? defaultH : d.height,
        x: isClick ? d.x - defaultW / 2 : d.x,
        y: isClick ? d.y - defaultH / 2 : d.y,
        name: defaultNameForType(d.type as CreateShapeType),
      };
      draftShapeRef.current = null;
      s.createShape(shape);
      s.setTool('select');
    } else if (
      (inter.mode === 'move' || inter.mode === 'resize' || inter.mode === 'rotate') &&
      inter.moved
    ) {
      const label =
        inter.mode === 'move' ? 'Move' : inter.mode === 'resize' ? 'Resize' : 'Rotate';
      s.commitShapeSnapshots(label, inter.initialShapes, s.shapes);
    }

    interactionRef.current = { mode: 'none' };
    draftConnectorRef.current = null;
    marqueeRef.current = null;
    snapGuidesRef.current = [];
    rotatingAngleRef.current = null;
    setCursor(spaceDownRef.current || s.tool === 'pan' ? 'grab' : 'default');
    markDirty();
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const s = usePrismStore.getState();
    const screenPt = getLocalScreenPoint(e);
    const worldPt = screenToWorld(screenPt, s.viewport);
    const hit = hitTestTopShape(spatialIndex, worldPt, s.viewport);
    if (hit && hit.type !== 'line' && !hit.locked) {
      s.setSelection([hit.id]);
      s.setEditingShapeId(hit.id);
    }
  };

  // Position inline text editor via worldToScreen
  const editorScreenPos = editingShape
    ? worldToScreen({ x: editingShape.x, y: editingShape.y }, store.viewport)
    : null;
  const editorCenterScreen = editingShape
    ? worldToScreen(getShapeCenter(editingShape), store.viewport)
    : null;

  const commitInlineEdit = () => {
    if (!editingShape) return;
    if (cancelEditRef.current) {
      cancelEditRef.current = false;
      store.setEditingShapeId(null);
      return;
    }
    if (editingShape.type === 'text') {
      const lines = inlineText.split('\n');
      const maxChars = Math.max(4, ...lines.map((l) => l.length));
      const fontSize = editingShape.fontSize ?? 22;
      const estW = Math.max(64, Math.round(maxChars * fontSize * 0.62 + 16));
      const estH = Math.max(32, Math.round(lines.length * fontSize * 1.35 + 8));
      store.updateSelectedProps({ text: inlineText, width: estW, height: estH });
    } else if (editingShape.type === 'frame') {
      store.updateSelectedProps({ name: inlineText.trim() || 'Frame' });
    } else {
      store.updateSelectedProps({ text: inlineText });
    }
    store.setEditingShapeId(null);
  };

  return (
    <div ref={wrapperRef} className="relative h-full w-full overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        style={{ cursor }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          cursorWorldRef.current = null;
          if (measureLinesRef.current.length > 0) {
            measureLinesRef.current = [];
            markDirty();
          }
        }}
        onDoubleClick={handleDoubleClick}
      />

      {/* Non-intrusive empty canvas hint with instant showcase & command triggers */}
      {store.shapes.length === 0 && !draftShapeRef.current && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="text-center px-6">
            <p
              className="font-display text-lg font-semibold tracking-tight"
              style={{ color: 'var(--prism-text)' }}
            >
              Draw without limits. Think in space.
            </p>
            <p className="mt-1.5 text-[13px]" style={{ color: 'var(--prism-text-muted)' }}>
              <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded border border-[var(--prism-border)] bg-[var(--prism-surface)]">R</kbd> rect
              {' · '}
              <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded border border-[var(--prism-border)] bg-[var(--prism-surface)]">D</kbd> diamond
              {' · '}
              <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded border border-[var(--prism-border)] bg-[var(--prism-surface)]">A</kbd> connect
              {' · '}
              <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded border border-[var(--prism-border)] bg-[var(--prism-surface)]">F</kbd> frame
              {' · '}
              <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded border border-[var(--prism-border)] bg-[var(--prism-surface)]">T</kbd> text
            </p>
            <div className="pointer-events-auto mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => store.loadShowcaseScene()}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--prism-accent)]/40 bg-[var(--prism-accent)] px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:opacity-92 transition-opacity cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Load Showcase
              </button>
              <button
                type="button"
                onClick={() => store.setCommandPaletteOpen(true)}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--prism-border)] bg-[var(--prism-surface)] px-3 py-1.5 text-xs font-medium text-[var(--prism-text)] shadow-sm hover:bg-[var(--prism-surface-subtle)] transition-colors cursor-pointer"
              >
                <CommandIcon className="h-3.5 w-3.5 text-[var(--prism-text-muted)]" />
                Commands
                <span className="font-mono text-[10.5px] text-[var(--prism-text-muted)]">⌘K</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* World-synced inline editor for Text shapes */}
      {editingShape && editingShape.type === 'text' && editorScreenPos && (
        <textarea
          autoFocus
          value={inlineText}
          onChange={(e) => setInlineText(e.target.value)}
          onBlur={commitInlineEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              cancelEditRef.current = true;
              store.setEditingShapeId(null);
            }
          }}
          className="absolute z-30 resize-none rounded border-2 border-[var(--prism-accent)] bg-transparent outline-none px-1 py-0.5"
          style={{
            left: editorScreenPos.x,
            top: editorScreenPos.y,
            width: Math.max(120, editingShape.width * store.viewport.zoom),
            height: Math.max(38, editingShape.height * store.viewport.zoom),
            fontSize: `${clamp((editingShape.fontSize ?? 22) * store.viewport.zoom, 10, 120)}px`,
            fontFamily: '"DM Sans", system-ui, sans-serif',
            fontWeight: 500,
            lineHeight: 1.32,
            color: editingShape.fill === 'transparent' ? editingShape.stroke : editingShape.fill,
          }}
        />
      )}

      {/* Centered compact inline label editor for Shapes & Frames */}
      {editingShape && editingShape.type !== 'text' && editingShape.type !== 'line' && editorScreenPos && editorCenterScreen && (
        <input
          autoFocus
          type="text"
          value={inlineText}
          onChange={(e) => setInlineText(e.target.value)}
          onBlur={commitInlineEdit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitInlineEdit();
            } else if (e.key === 'Escape') {
              cancelEditRef.current = true;
              store.setEditingShapeId(null);
            }
          }}
          className="absolute z-30 rounded-md border-2 border-[var(--prism-accent)] bg-[var(--prism-surface)] px-2 py-1 text-center text-xs font-medium text-[var(--prism-text)] shadow-sm outline-none"
          style={
            editingShape.type === 'frame'
              ? {
                  left: editorScreenPos.x,
                  top: editorScreenPos.y - 30,
                  minWidth: 160,
                }
              : {
                  left: editorCenterScreen.x - 84,
                  top: editorCenterScreen.y - 16,
                  width: 168,
                }
          }
        />
      )}
    </div>
  );
};
