import React, { useMemo, useState } from 'react';
import {
  Circle,
  Diamond,
  Eye,
  EyeOff,
  Frame,
  GripVertical,
  Lock,
  Minus,
  Square,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import { ShapeType } from '@/src/engine/types';
import { usePrismStore } from '@/src/store/usePrismStore';

function ShapeIcon({ type }: { type: ShapeType }) {
  if (type === 'ellipse') return <Circle className="h-3.5 w-3.5 shrink-0" />;
  if (type === 'diamond') return <Diamond className="h-3.5 w-3.5 shrink-0" />;
  if (type === 'frame') return <Frame className="h-3.5 w-3.5 shrink-0" />;
  if (type === 'line') return <Minus className="h-3.5 w-3.5 shrink-0" />;
  if (type === 'text') return <Type className="h-3.5 w-3.5 shrink-0" />;
  return <Square className="h-3.5 w-3.5 shrink-0" />;
}

export const LayersSidebar: React.FC = () => {
  const store = usePrismStore();
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const ordered = useMemo(
    () => [...store.shapes].sort((a, b) => b.zIndex - a.zIndex),
    [store.shapes],
  );

  if (!store.leftOpen) return null;

  return (
    <aside
      aria-label="Layers"
      className="fixed left-3 top-[68px] bottom-3 z-20 flex w-[236px] flex-col rounded-xl border border-[var(--prism-border)] bg-[var(--prism-surface)] shadow-sm overflow-hidden"
    >
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--prism-border)] px-3.5">
        <span className="font-display text-xs font-semibold text-[var(--prism-text)]">Layers</span>
        <span className="font-mono text-[10.5px] tabular-nums text-[var(--prism-text-muted)]">
          {store.shapes.length}
          {store.connectors.length > 0 ? ` · ${store.connectors.length}↗` : ''}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto prism-scroll p-2 space-y-0.5">
        {ordered.length === 0 ? (
          <p className="px-2 py-8 text-center text-xs text-[var(--prism-text-muted)]">
            No shapes on canvas yet.
          </p>
        ) : (
          ordered.map((shape) => {
            const isSelected = store.selectedIds.includes(shape.id);
            const isDropTarget = dropTargetId === shape.id && draggedId !== shape.id;
            const label =
              shape.type === 'text'
                ? (shape.text || 'Text').slice(0, 20)
                : shape.name || `${shape.type[0].toUpperCase()}${shape.type.slice(1)}`;

            return (
              <div
                key={shape.id}
                draggable
                onDragStart={() => setDraggedId(shape.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (draggedId && draggedId !== shape.id) setDropTargetId(shape.id);
                }}
                onDragLeave={() => setDropTargetId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedId && draggedId !== shape.id) {
                    store.reorderLayer(draggedId, shape.id);
                  }
                  setDraggedId(null);
                  setDropTargetId(null);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDropTargetId(null);
                }}
                onClick={(e) => {
                  if (e.shiftKey) {
                    const set = new Set(store.selectedIds);
                    if (set.has(shape.id)) set.delete(shape.id);
                    else set.add(shape.id);
                    store.setSelection(Array.from(set));
                  } else {
                    store.setSelection(store.expandGroupIds([shape.id]));
                  }
                }}
                className={`group flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-xs transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--prism-accent)]/12 text-[var(--prism-accent)] font-medium'
                    : 'text-[var(--prism-text)] hover:bg-[var(--prism-surface-subtle)]'
                } ${shape.hidden ? 'opacity-45' : ''} ${
                  isDropTarget ? 'ring-1 ring-[var(--prism-accent)]' : ''
                }`}
              >
                <GripVertical className="h-3 w-3 shrink-0 opacity-30 group-hover:opacity-70 cursor-grab" />
                <ShapeIcon type={shape.type} />
                <span className="min-w-0 flex-1 truncate">{label}</span>

                {shape.groupId && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--prism-accent)] opacity-60 group-hover:hidden"
                    title="Grouped"
                  />
                )}

                <div
                  className={`${
                    shape.locked || shape.hidden ? 'flex' : 'hidden group-hover:flex'
                  } items-center gap-0.5 shrink-0`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      store.toggleLocked(shape.id);
                    }}
                    title={shape.locked ? 'Unlock' : 'Lock'}
                    aria-label={shape.locked ? 'Unlock layer' : 'Lock layer'}
                    className={`flex h-5 w-5 items-center justify-center rounded cursor-pointer ${
                      shape.locked
                        ? 'text-[var(--prism-accent)]'
                        : 'text-[var(--prism-text-muted)] hover:text-[var(--prism-text)]'
                    }`}
                  >
                    {shape.locked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      store.toggleHidden(shape.id);
                    }}
                    title={shape.hidden ? 'Show' : 'Hide'}
                    aria-label={shape.hidden ? 'Show layer' : 'Hide layer'}
                    className="flex h-5 w-5 items-center justify-center rounded text-[var(--prism-text-muted)] hover:text-[var(--prism-text)] cursor-pointer"
                  >
                    {shape.hidden ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      store.setSelection([shape.id]);
                      store.deleteSelected();
                    }}
                    title="Delete layer"
                    aria-label="Delete layer"
                    className="hidden group-hover:flex h-5 w-5 items-center justify-center rounded text-[var(--prism-text-muted)] hover:text-[#FF5A5F] cursor-pointer"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="flex h-9 shrink-0 items-center justify-between border-t border-[var(--prism-border)] px-3.5 text-[11px] text-[var(--prism-text-muted)]">
        <span>{store.saveStatus === 'saving' ? 'Saving…' : 'Saved locally'}</span>
        {(store.shapes.length > 0 || store.connectors.length > 0) && (
          <button
            type="button"
            onClick={store.clearCanvas}
            className="font-medium hover:text-[#FF5A5F] transition-colors cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>
    </aside>
  );
};
