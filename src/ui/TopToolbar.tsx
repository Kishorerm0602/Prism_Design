import React from 'react';
import {
  ArrowRight,
  Circle,
  Diamond,
  Frame,
  Hand,
  Maximize2,
  Minus,
  Moon,
  MousePointer2,
  PanelLeft,
  PanelRight,
  Redo2,
  ScanSearch,
  Search,
  Square,
  Sun,
  Type,
  Undo2,
} from 'lucide-react';
import { Tool } from '@/src/engine/types';
import { usePrismStore } from '@/src/store/usePrismStore';

const TOOLS: {
  id: Tool;
  label: string;
  keyHint: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'select', label: 'Select', keyHint: 'V', icon: MousePointer2 },
  { id: 'rectangle', label: 'Rectangle', keyHint: 'R', icon: Square },
  { id: 'ellipse', label: 'Ellipse', keyHint: 'O', icon: Circle },
  { id: 'diamond', label: 'Diamond', keyHint: 'D', icon: Diamond },
  { id: 'line', label: 'Line', keyHint: 'L', icon: Minus },
  { id: 'connector', label: 'Connector', keyHint: 'A', icon: ArrowRight },
  { id: 'text', label: 'Text', keyHint: 'T', icon: Type },
  { id: 'frame', label: 'Frame', keyHint: 'F', icon: Frame },
  { id: 'pan', label: 'Pan', keyHint: 'H', icon: Hand },
];

export const TopToolbar: React.FC<{
  containerSizeRef: React.MutableRefObject<{ width: number; height: number }>;
}> = ({ containerSizeRef }) => {
  const store = usePrismStore();
  const zoomPct = Math.round(store.viewport.zoom * 100);

  return (
    <header
      className="fixed top-3 left-1/2 z-30 -translate-x-1/2 flex items-center gap-1.5 rounded-xl border border-[var(--prism-border)] bg-[var(--prism-surface)] px-2 py-1.5 shadow-sm max-w-[calc(100vw-24px)] overflow-x-auto"
      role="toolbar"
      aria-label="PRISM design tools"
    >
      {/* Left sidebar toggle + Brand wordmark */}
      <div className="flex items-center gap-1 shrink-0 pr-1.5 border-r border-[var(--prism-border)]">
        <button
          type="button"
          onClick={store.toggleLeft}
          title="Toggle layers sidebar"
          aria-label="Toggle layers sidebar"
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--prism-accent)] ${
            store.leftOpen
              ? 'bg-[var(--prism-surface-subtle)] text-[var(--prism-text)]'
              : 'text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)]'
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>
        <div className="hidden md:flex items-center gap-1.5 pl-0.5 pr-1">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <polygon points="12,2 22,19 2,19" stroke="var(--prism-accent)" strokeWidth="2.2" strokeLinejoin="round" />
            <line x1="12" y1="2" x2="12" y2="19" stroke="var(--prism-accent)" strokeWidth="1.4" strokeOpacity="0.45" />
          </svg>
          <span className="font-display text-[13px] font-bold tracking-tight whitespace-nowrap text-[var(--prism-text)]">
            PRISM
          </span>
        </div>
      </div>

      {/* Tool Selector */}
      <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Drawing tools">
        {TOOLS.map((t) => {
          const Icon = t.icon;
          const active = store.tool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => store.setTool(t.id)}
              title={`${t.label} (${t.keyHint})`}
              aria-label={`${t.label} tool`}
              aria-pressed={active}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--prism-accent)] ${
                active
                  ? 'bg-[var(--prism-accent)] text-white'
                  : 'text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)]'
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
      </div>

      <span className="h-5 w-px bg-[var(--prism-border)] shrink-0" />

      {/* Undo / Redo */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={store.undo}
          disabled={store.undoStack.length === 0}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--prism-text)] hover:bg-[var(--prism-surface-subtle)] disabled:opacity-30 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--prism-accent)]"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={store.redo}
          disabled={store.redoStack.length === 0}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--prism-text)] hover:bg-[var(--prism-surface-subtle)] disabled:opacity-30 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--prism-accent)]"
        >
          <Redo2 className="h-4 w-4" />
        </button>
      </div>

      <span className="h-5 w-px bg-[var(--prism-border)] shrink-0" />

      {/* Zoom % + Fit to Screen */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={() =>
            store.resetZoom(containerSizeRef.current.width, containerSizeRef.current.height)
          }
          title="Reset zoom to 100% (0)"
          className="min-w-[46px] rounded-lg px-1.5 py-1 text-center font-mono text-[11px] font-medium tabular-nums text-[var(--prism-text)] hover:bg-[var(--prism-surface-subtle)] transition-colors cursor-pointer whitespace-nowrap"
        >
          {zoomPct}%
        </button>
        <button
          type="button"
          onClick={() =>
            store.zoomToFit(containerSizeRef.current.width, containerSizeRef.current.height)
          }
          title="Fit all shapes to screen (1)"
          aria-label="Fit to screen"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--prism-accent)]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <span className="h-5 w-px bg-[var(--prism-border)] shrink-0" />

      {/* X-Ray + Command Palette */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={store.toggleXRay}
          title="Toggle Engine X-Ray (Shift+X)"
          aria-label="Toggle Engine X-Ray"
          aria-pressed={store.xrayEnabled}
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--prism-accent)] ${
            store.xrayEnabled
              ? 'bg-[var(--prism-accent)]/15 text-[var(--prism-accent)]'
              : 'text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)]'
          }`}
        >
          <ScanSearch className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => store.setCommandPaletteOpen(true)}
          title="Command Palette (⌘K)"
          aria-label="Open Command Palette"
          className="flex h-8 items-center gap-1 rounded-lg px-2 text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--prism-accent)]"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden lg:inline font-mono text-[10.5px]">⌘K</span>
        </button>
      </div>

      <span className="h-5 w-px bg-[var(--prism-border)] shrink-0" />

      {/* Theme toggle + Right properties panel toggle */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={() => store.setDarkMode(!store.darkMode)}
          title={store.darkMode ? 'Light mode' : 'Dark mode'}
          aria-label="Toggle color theme"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--prism-accent)]"
        >
          {store.darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={store.toggleRight}
          title="Toggle properties panel"
          aria-label="Toggle properties panel"
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--prism-accent)] ${
            store.rightOpen
              ? 'bg-[var(--prism-surface-subtle)] text-[var(--prism-text)]'
              : 'text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)]'
          }`}
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
