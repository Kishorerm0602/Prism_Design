import { getConnectorGeometry, getGroupBounds, getShapeCenter, uid } from './coordinates';
import { renderPrismCanvas, readThemeFromCSS } from './renderer';
import { SpatialGridIndex } from './spatialIndex';
import { Connector, PrismDocumentState, Shape } from './types';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportPrismPng(shapes: Shape[], connectors: Connector[], scale = 2): void {
  const visible = shapes.filter((s) => !s.hidden);
  const bounds = getGroupBounds(visible) ?? { x: -400, y: -260, width: 800, height: 520 };
  const pad = 64;
  const w = Math.max(320, Math.ceil(bounds.width + pad * 2));
  const h = Math.max(240, Math.ceil(bounds.height + pad * 2));

  const off = document.createElement('canvas');
  off.width = Math.min(4096, Math.round(w * scale));
  off.height = Math.min(4096, Math.round(h * scale));
  const ctx = off.getContext('2d');
  if (!ctx) return;

  const idx = new SpatialGridIndex();
  idx.rebuild(visible);

  renderPrismCanvas(ctx, {
    width: w,
    height: h,
    dpr: scale,
    viewport: { panX: -bounds.x + pad, panY: -bounds.y + pad, zoom: 1 },
    shapes: visible,
    connectors,
    spatialIndex: idx,
    selectedIds: [],
    selectedConnectorId: null,
    hoveredId: null,
    hoveredHandle: null,
    draftShape: null,
    draftConnector: null,
    marqueeWorld: null,
    snapGuides: [],
    measureLines: [],
    showGrid: false,
    xrayEnabled: false,
    showPortsForId: null,
    editingShapeId: null,
    rotatingAngleReadout: null,
    theme: readThemeFromCSS(),
  });

  off.toBlob((blob) => {
    if (blob) downloadBlob(blob, 'prism-canvas.png');
  }, 'image/png');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportPrismSvg(shapes: Shape[], connectors: Connector[]): void {
  const visible = shapes.filter((s) => !s.hidden);
  const bounds = getGroupBounds(visible) ?? { x: -400, y: -260, width: 800, height: 520 };
  const pad = 48;
  const vx = bounds.x - pad;
  const vy = bounds.y - pad;
  const vw = Math.ceil(bounds.width + pad * 2);
  const vh = Math.ceil(bounds.height + pad * 2);
  const theme = readThemeFromCSS();
  const byId = new Map(visible.map((s) => [s.id, s]));

  const dashAttr = (style?: Shape['strokeStyle'], sw = 2) =>
    style === 'dashed'
      ? ` stroke-dasharray="${sw * 3.5} ${sw * 2.5}"`
      : style === 'dotted'
      ? ` stroke-dasharray="${sw} ${sw * 2.4}"`
      : '';

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">`,
    `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${theme.canvasBg}"/>`,
    `<defs>`,
    `<marker id="prism-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">`,
    `<path d="M 0 1 L 9 5 L 0 9 z" fill="#5B5BF6"/>`,
    `</marker>`,
    `</defs>`,
  ];

  // Connectors
  for (const con of connectors) {
    const s = byId.get(con.sourceId);
    const t = byId.get(con.targetId);
    if (!s || !t) continue;
    const g = getConnectorGeometry(s, t, con);
    const d =
      con.route === 'curved'
        ? `M ${g.start.x} ${g.start.y} C ${g.c1.x} ${g.c1.y}, ${g.c2.x} ${g.c2.y}, ${g.end.x} ${g.end.y}`
        : g.poly.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    parts.push(
      `<path d="${d}" fill="none" stroke="${con.stroke}" stroke-width="${con.strokeWidth}"${dashAttr(con.strokeStyle, con.strokeWidth)}${con.arrowEnd ? ' marker-end="url(#prism-arrow)"' : ''}/>`,
    );
  }

  // Shapes sorted
  const sorted = [...visible].sort((a, b) => a.zIndex - b.zIndex);
  for (const s of sorted) {
    const c = getShapeCenter(s);
    const tr = s.rotation ? ` transform="rotate(${s.rotation} ${c.x} ${c.y})"` : '';
    const op = s.opacity !== undefined && s.opacity < 1 ? ` opacity="${s.opacity}"` : '';
    const da = dashAttr(s.strokeStyle, s.strokeWidth);

    if (s.type === 'rectangle' || s.type === 'frame') {
      parts.push(
        `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" rx="${s.cornerRadius ?? 6}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"${da}${op}${tr}/>`,
      );
      if (s.text) {
        parts.push(
          `<text x="${c.x}" y="${c.y + 4}" text-anchor="middle" font-family="sans-serif" font-size="${s.fontSize ?? 14}" fill="#1C1C1E">${escapeXml(s.text)}</text>`,
        );
      }
    } else if (s.type === 'ellipse') {
      parts.push(
        `<ellipse cx="${c.x}" cy="${c.y}" rx="${s.width / 2}" ry="${s.height / 2}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"${da}${op}${tr}/>`,
      );
    } else if (s.type === 'diamond') {
      parts.push(
        `<polygon points="${c.x},${s.y} ${s.x + s.width},${c.y} ${c.x},${s.y + s.height} ${s.x},${c.y}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"${da}${op}${tr}/>`,
      );
    } else if (s.type === 'line') {
      const y1 = s.lineFlipY ? s.y + s.height : s.y;
      const y2 = s.lineFlipY ? s.y : s.y + s.height;
      parts.push(
        `<line x1="${s.x}" y1="${y1}" x2="${s.x + s.width}" y2="${y2}" stroke="${s.stroke}" stroke-width="${s.strokeWidth}"${da}${op}${tr}/>`,
      );
    } else if (s.type === 'text') {
      parts.push(
        `<text x="${s.x + 2}" y="${s.y + (s.fontSize ?? 20)}" font-family="sans-serif" font-size="${s.fontSize ?? 20}" font-weight="600" fill="${s.fill}"${op}${tr}>${escapeXml(s.text || '')}</text>`,
      );
    }
  }

  parts.push('</svg>');
  downloadBlob(new Blob([parts.join('\n')], { type: 'image/svg+xml;charset=utf-8' }), 'prism-canvas.svg');
}

export function exportPrismJson(shapes: Shape[], connectors: Connector[], viewport: PrismDocumentState['viewport']): void {
  const payload: PrismDocumentState = {
    shapes,
    connectors,
    viewport,
    updatedAt: Date.now(),
  };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'prism-scene.json');
}

export function parseImportedJson(raw: string): { shapes: Shape[]; connectors: Connector[] } {
  const data = JSON.parse(raw) as Partial<PrismDocumentState>;
  if (!data || !Array.isArray(data.shapes)) {
    throw new Error('Invalid PRISM JSON file.');
  }
  const shapes = data.shapes.filter(
    (s): s is Shape =>
      Boolean(s && typeof s.id === 'string' && typeof s.x === 'number' && typeof s.y === 'number'),
  );
  const ids = new Set(shapes.map((s) => s.id));
  const connectors = Array.isArray(data.connectors)
    ? data.connectors.filter((c) => c && ids.has(c.sourceId) && ids.has(c.targetId))
    : [];
  return { shapes, connectors };
}

/**
 * Generates an inspiring architecture showcase demonstrating PRISM's Canvas 2D pipeline,
 * frames, rounded cards, diamond decisions, ellipses, rotated badges, and magnetic connectors.
 */
export function buildShowcaseScene(): { shapes: Shape[]; connectors: Connector[] } {
  const f1 = 'demo_frame_1';
  const f2 = 'demo_frame_2';
  const shapes: Shape[] = [
    { id: f1, type: 'frame', x: -460, y: -210, width: 430, height: 390, rotation: 0, fill: '#FFFFFF', stroke: '#E4E4E2', strokeWidth: 1.5, cornerRadius: 14, zIndex: 1, name: '01 · Input & Coordinate Boundary' },
    { id: f2, type: 'frame', x: 20, y: -210, width: 450, height: 390, rotation: 0, fill: '#FFFFFF', stroke: '#E4E4E2', strokeWidth: 1.5, cornerRadius: 14, zIndex: 2, name: '02 · Spatial Query & Render Loop' },
    { id: 'demo_title', type: 'text', x: -460, y: -286, width: 420, height: 42, rotation: 0, fill: '#1C1C1E', stroke: '#1C1C1E', strokeWidth: 0, zIndex: 10, text: 'PRISM Rendering Pipeline', fontSize: 28, name: 'Title' },
    { id: 'demo_sub', type: 'text', x: -460, y: -248, width: 520, height: 26, rotation: 0, fill: '#7A7A7E', stroke: '#7A7A7E', strokeWidth: 0, zIndex: 11, text: 'Toggle X-Ray (Cmd/Ctrl+K) to inspect live spatial hash cells', fontSize: 13.5, name: 'Subtitle' },
    { id: 'demo_ptr', type: 'ellipse', x: -420, y: -156, width: 148, height: 68, rotation: 0, fill: '#EEF0FF', stroke: '#5B5BF6', strokeWidth: 2, zIndex: 12, text: 'Pointer Event', fontSize: 13, name: 'Pointer Event' },
    { id: 'demo_stw', type: 'rectangle', x: -230, y: -156, width: 162, height: 68, rotation: 0, fill: '#1C1C1E', stroke: '#1C1C1E', strokeWidth: 2, cornerRadius: 10, zIndex: 13, text: 'screenToWorld()', fontSize: 13, name: 'screenToWorld' },
    { id: 'demo_cmd', type: 'rectangle', x: -420, y: -28, width: 164, height: 70, rotation: 0, fill: '#F7F7F5', stroke: '#1C1C1E', strokeWidth: 1.75, cornerRadius: 10, zIndex: 14, text: 'Command Stack', fontSize: 13, name: 'Command Stack' },
    { id: 'demo_idb', type: 'rectangle', x: -214, y: 80, width: 146, height: 62, rotation: 0, fill: '#ECFDF5', stroke: '#10B981', strokeWidth: 1.75, cornerRadius: 10, zIndex: 15, text: 'IndexedDB Save', fontSize: 12.5, name: 'IndexedDB' },
    { id: 'demo_dec', type: 'diamond', x: 64, y: -162, width: 162, height: 96, rotation: 0, fill: '#FEF3C7', stroke: '#F59E0B', strokeWidth: 2, zIndex: 16, text: 'Dirty Flag?', fontSize: 13, name: 'Dirty Flag' },
    { id: 'demo_hash', type: 'rectangle', x: 274, y: -150, width: 162, height: 72, rotation: 0, fill: '#EEF0FF', stroke: '#5B5BF6', strokeWidth: 2, cornerRadius: 10, zIndex: 17, text: 'Spatial Hash Grid', fontSize: 13, name: 'Spatial Grid' },
    { id: 'demo_cull', type: 'rectangle', x: 74, y: 12, width: 154, height: 68, rotation: 0, fill: '#FFFFFF', stroke: '#5B5BF6', strokeWidth: 1.8, strokeStyle: 'dashed', cornerRadius: 10, zIndex: 18, text: 'Viewport Cull', fontSize: 13, name: 'Viewport Cull' },
    { id: 'demo_draw', type: 'rectangle', x: 274, y: 12, width: 162, height: 68, rotation: 0, fill: '#5B5BF6', stroke: '#5B5BF6', strokeWidth: 2, cornerRadius: 10, zIndex: 19, text: 'Canvas 2D Draw', fontSize: 13, name: 'Canvas 2D Draw' },
    { id: 'demo_badge', type: 'ellipse', x: 356, y: 108, width: 88, height: 42, rotation: -6, fill: '#FFE4E6', stroke: '#FF5A5F', strokeWidth: 1.6, zIndex: 20, text: '60 fps', fontSize: 12, name: 'Target Badge' },
  ];

  const connectors: Connector[] = [
    { id: 'dc_1', sourceId: 'demo_ptr', targetId: 'demo_stw', sourceAnchor: 'right', targetAnchor: 'left', route: 'curved', stroke: '#5B5BF6', strokeWidth: 2, strokeStyle: 'solid', arrowEnd: true },
    { id: 'dc_2', sourceId: 'demo_stw', targetId: 'demo_dec', sourceAnchor: 'right', targetAnchor: 'left', route: 'curved', stroke: '#5B5BF6', strokeWidth: 2, strokeStyle: 'solid', label: 'world pt', arrowEnd: true },
    { id: 'dc_3', sourceId: 'demo_stw', targetId: 'demo_cmd', sourceAnchor: 'bottom', targetAnchor: 'top', route: 'orthogonal', stroke: '#7A7A7E', strokeWidth: 1.75, strokeStyle: 'solid', arrowEnd: true },
    { id: 'dc_4', sourceId: 'demo_cmd', targetId: 'demo_idb', sourceAnchor: 'bottom', targetAnchor: 'left', route: 'curved', stroke: '#10B981', strokeWidth: 1.75, strokeStyle: 'dashed', label: '400ms', arrowEnd: true },
    { id: 'dc_5', sourceId: 'demo_dec', targetId: 'demo_hash', sourceAnchor: 'right', targetAnchor: 'left', route: 'straight', stroke: '#F59E0B', strokeWidth: 2, strokeStyle: 'solid', label: 'hit', arrowEnd: true },
    { id: 'dc_6', sourceId: 'demo_dec', targetId: 'demo_cull', sourceAnchor: 'bottom', targetAnchor: 'top', route: 'straight', stroke: '#5B5BF6', strokeWidth: 2, strokeStyle: 'solid', label: 'paint', arrowEnd: true },
    { id: 'dc_7', sourceId: 'demo_cull', targetId: 'demo_draw', sourceAnchor: 'right', targetAnchor: 'left', route: 'curved', stroke: '#5B5BF6', strokeWidth: 2, strokeStyle: 'solid', arrowEnd: true },
  ];

  return { shapes, connectors };
}

/**
 * Generates 250 distributed shapes across world space to demonstrate live spatial hashing
 * and viewport culling performance in real time.
 */
export function buildStressTestBatch(startZ: number, count = 250): Shape[] {
  const palette = [
    { fill: '#EEF0FF', stroke: '#5B5BF6' },
    { fill: '#ECFDF5', stroke: '#10B981' },
    { fill: '#FEF3C7', stroke: '#F59E0B' },
    { fill: '#FFE4E6', stroke: '#FF5A5F' },
    { fill: '#FFFFFF', stroke: '#1C1C1E' },
  ];
  const types: Shape['type'][] = ['rectangle', 'ellipse', 'diamond'];
  const out: Shape[] = [];
  const cols = 18;

  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const p = palette[i % palette.length];
    const t = types[i % types.length];
    out.push({
      id: uid('bench'),
      type: t,
      x: (col - cols / 2) * 140 + (Math.random() - 0.5) * 32,
      y: (row - Math.floor(count / cols) / 2) * 120 + (Math.random() - 0.5) * 28,
      width: 68 + (i % 4) * 12,
      height: t === 'ellipse' ? 56 : 52 + (i % 3) * 10,
      rotation: i % 5 === 0 ? (i * 11) % 360 : 0,
      fill: p.fill,
      stroke: p.stroke,
      strokeWidth: 1.5,
      cornerRadius: 8,
      zIndex: startZ + i,
      name: `Item ${i + 1}`,
    });
  }
  return out;
}
