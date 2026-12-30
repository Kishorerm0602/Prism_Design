import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowRight,
  Circle,
  Diamond,
  Download,
  FileJson,
  Frame,
  Grid,
  Group,
  Hand,
  Image as ImageIcon,
  Maximize2,
  Map as MapIcon,
  Minus,
  Moon,
  MousePointer2,
  Ruler,
  ScanSearch,
  Search,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Type,
  Ungroup,
  Upload,
  Zap,
} from 'lucide-react';
import {
  exportPrismJson,
  exportPrismPng,
  exportPrismSvg,
  parseImportedJson,
} from '@/src/engine/exporters';
import { usePrismStore } from '@/src/store/usePrismStore';

interface PaletteAction {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export const CommandPalette: React.FC<{
  containerSizeRef: React.MutableRefObject<{ width: number; height: number }>;
}> = ({ containerSizeRef }) => {
  const open = usePrismStore((s) => s.commandPaletteOpen);
  const setOpen = usePrismStore((s) => s.setCommandPaletteOpen);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const actions = useMemo<PaletteAction[]>(() => {
    const get = usePrismStore.getState;
    return [
      // Scenes & Benchmarks
      {
        id: 'scene-showcase',
        group: 'Scenes',
        label: 'Load Pipeline Showcase Scene',
        hint: 'Demo',
        icon: Sparkles,
        run: () => get().loadShowcaseScene(),
      },
      {
        id: 'scene-stress',
        group: 'Scenes',
        label: 'Add 250 Benchmark Shapes',
        hint: 'Stress Test',
        icon: Zap,
        run: () => get().addStressTestBatch(250),
      },

      // Overlays & View
      {
        id: 'view-xray',
        group: 'View & Overlays',
        label: 'Toggle Engine X-Ray (Spatial Grid & AABBs)',
        hint: '⇧X',
        icon: ScanSearch,
        run: () => get().toggleXRay(),
      },
      {
        id: 'view-minimap',
        group: 'View & Overlays',
        label: 'Toggle Minimap',
        icon: MapIcon,
        run: () => get().toggleMinimap(),
      },
      {
        id: 'view-rulers',
        group: 'View & Overlays',
        label: 'Toggle Adaptive Rulers',
        icon: Ruler,
        run: () => get().toggleRulers(),
      },
      {
        id: 'view-grid',
        group: 'View & Overlays',
        label: 'Toggle Dot Grid',
        icon: Grid,
        run: () => get().toggleGrid(),
      },
      {
        id: 'view-theme',
        group: 'View & Overlays',
        label: 'Toggle Light / Dark Theme',
        icon: get().darkMode ? Sun : Moon,
        run: () => get().setDarkMode(!get().darkMode),
      },
      {
        id: 'view-fit',
        group: 'View & Overlays',
        label: 'Fit All Shapes to Screen',
        hint: '1',
        icon: Maximize2,
        run: () =>
          get().zoomToFit(containerSizeRef.current.width, containerSizeRef.current.height),
      },
      {
        id: 'view-100',
        group: 'View & Overlays',
        label: 'Reset Zoom to 100%',
        hint: '0',
        icon: Maximize2,
        run: () =>
          get().resetZoom(containerSizeRef.current.width, containerSizeRef.current.height),
      },

      // Tools
      { id: 'tool-select', group: 'Tools', label: 'Select Tool', hint: 'V', icon: MousePointer2, run: () => get().setTool('select') },
      { id: 'tool-rect', group: 'Tools', label: 'Rectangle Tool', hint: 'R', icon: Square, run: () => get().setTool('rectangle') },
      { id: 'tool-ellipse', group: 'Tools', label: 'Ellipse Tool', hint: 'O', icon: Circle, run: () => get().setTool('ellipse') },
      { id: 'tool-diamond', group: 'Tools', label: 'Diamond Tool', hint: 'D', icon: Diamond, run: () => get().setTool('diamond') },
      { id: 'tool-line', group: 'Tools', label: 'Line Tool', hint: 'L', icon: Minus, run: () => get().setTool('line') },
      { id: 'tool-connector', group: 'Tools', label: 'Smart Connector Tool', hint: 'A', icon: ArrowRight, run: () => get().setTool('connector') },
      { id: 'tool-text', group: 'Tools', label: 'Text Tool', hint: 'T', icon: Type, run: () => get().setTool('text') },
      { id: 'tool-frame', group: 'Tools', label: 'Frame / Artboard Tool', hint: 'F', icon: Frame, run: () => get().setTool('frame') },
      { id: 'tool-pan', group: 'Tools', label: 'Pan Tool', hint: 'H', icon: Hand, run: () => get().setTool('pan') },

      // Arrange & Group
      { id: 'arr-left', group: 'Arrange', label: 'Align Left', icon: AlignStartVertical, run: () => get().alignSelected('left') },
      { id: 'arr-center', group: 'Arrange', label: 'Align Center Horizontal', icon: AlignCenterVertical, run: () => get().alignSelected('center') },
      { id: 'arr-right', group: 'Arrange', label: 'Align Right', icon: AlignEndVertical, run: () => get().alignSelected('right') },
      { id: 'arr-top', group: 'Arrange', label: 'Align Top', icon: AlignStartHorizontal, run: () => get().alignSelected('top') },
      { id: 'arr-middle', group: 'Arrange', label: 'Align Middle Vertical', icon: AlignCenterHorizontal, run: () => get().alignSelected('middle') },
      { id: 'arr-bottom', group: 'Arrange', label: 'Align Bottom', icon: AlignEndHorizontal, run: () => get().alignSelected('bottom') },
      { id: 'arr-dist-h', group: 'Arrange', label: 'Distribute Horizontally (3+)', icon: AlignCenterVertical, run: () => get().distributeSelected('h') },
      { id: 'arr-dist-v', group: 'Arrange', label: 'Distribute Vertically (3+)', icon: AlignCenterHorizontal, run: () => get().distributeSelected('v') },
      { id: 'arr-group', group: 'Arrange', label: 'Group Selected', hint: '⌘G', icon: Group, run: () => get().groupSelected() },
      { id: 'arr-ungroup', group: 'Arrange', label: 'Ungroup Selected', hint: '⇧⌘G', icon: Ungroup, run: () => get().ungroupSelected() },

      // Export & Import
      {
        id: 'exp-png',
        group: 'Export & Import',
        label: 'Export PNG (2× Retina)',
        icon: ImageIcon,
        run: () => exportPrismPng(get().shapes, get().connectors, 2),
      },
      {
        id: 'exp-svg',
        group: 'Export & Import',
        label: 'Export SVG Vector',
        icon: Download,
        run: () => exportPrismSvg(get().shapes, get().connectors),
      },
      {
        id: 'exp-json',
        group: 'Export & Import',
        label: 'Export Scene JSON',
        icon: FileJson,
        run: () => exportPrismJson(get().shapes, get().connectors, get().viewport),
      },
      {
        id: 'imp-json',
        group: 'Export & Import',
        label: 'Import Scene JSON…',
        icon: Upload,
        run: () => fileRef.current?.click(),
      },
      {
        id: 'canvas-clear',
        group: 'Export & Import',
        label: 'Clear Canvas',
        icon: Trash2,
        run: () => get().clearCanvas(),
      },
    ];
  }, [containerSizeRef, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const execute = (action: PaletteAction) => {
    const keepOpenForFile = action.id === 'imp-json';
    if (!keepOpenForFile) setOpen(false);
    action.run();
  };

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            const raw = await file.text();
            const parsed = parseImportedJson(raw);
            usePrismStore.getState().importScene(parsed.shapes, parsed.connectors);
            setOpen(false);
          } catch {
            // Keep UI quiet on malformed JSON
            setOpen(false);
          }
        }}
      />

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/25 pt-[12vh] px-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="w-full max-w-[520px] overflow-hidden rounded-2xl border border-[var(--prism-border)] bg-[var(--prism-surface)] shadow-xl"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--prism-border)] px-3.5 py-2.5">
              <Search className="h-4 w-4 shrink-0 text-[var(--prism-text-muted)]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setOpen(false);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter' && filtered[activeIdx]) {
                    e.preventDefault();
                    execute(filtered[activeIdx]);
                  }
                }}
                placeholder="Type a command, tool, or export…"
                className="flex-1 bg-transparent text-sm text-[var(--prism-text)] placeholder:text-[var(--prism-text-muted)] outline-none"
              />
              <kbd className="rounded border border-[var(--prism-border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--prism-text-muted)]">
                Esc
              </kbd>
            </div>

            <div className="max-h-[340px] overflow-y-auto prism-scroll p-1.5">
              {filtered.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--prism-text-muted)]">
                  No matching commands.
                </p>
              ) : (
                filtered.map((action, idx) => {
                  const Icon = action.icon;
                  const active = idx === activeIdx;
                  const showGroup = idx === 0 || filtered[idx - 1].group !== action.group;
                  return (
                    <React.Fragment key={action.id}>
                      {showGroup && (
                        <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--prism-text-muted)]">
                          {action.group}
                        </div>
                      )}
                      <button
                        type="button"
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => execute(action)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--prism-accent)]/12 text-[var(--prism-accent)]'
                            : 'text-[var(--prism-text)] hover:bg-[var(--prism-surface-subtle)]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                        <span className="flex-1 truncate">{action.label}</span>
                        {action.hint && (
                          <span className="font-mono text-[10.5px] text-[var(--prism-text-muted)]">
                            {action.hint}
                          </span>
                        )}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
