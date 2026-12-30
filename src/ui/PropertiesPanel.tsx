import React from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  Copy,
  Download,
  Group,
  Image as ImageIcon,
  Lock,
  Sparkles,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import { exportPrismPng, exportPrismSvg } from '@/src/engine/exporters';
import { ConnectorRoute, StrokeStyle } from '@/src/engine/types';
import { usePrismStore } from '@/src/store/usePrismStore';

const SWATCHES = [
  '#FFFFFF',
  '#F7F7F5',
  '#1C1C1E',
  '#5B5BF6',
  '#FF5A5F',
  '#10B981',
  '#F59E0B',
  '#3B82F6',
  '#EEF0FF',
  'transparent',
];

const SwitchRow: React.FC<{ label: string; checked: boolean; onToggle: () => void }> = ({
  label,
  checked,
  onToggle,
}) => (
  <div className="flex items-center justify-between">
    <span className="text-xs text-[var(--prism-text)]">{label}</span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`relative h-5 w-9 rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-[var(--prism-accent)]' : 'bg-[var(--prism-border)]'
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'left-4.5' : 'left-0.5'
        }`}
      />
    </button>
  </div>
);

export const PropertiesPanel: React.FC = () => {
  const store = usePrismStore();
  if (!store.rightOpen) return null;

  const selectedCon = store.selectedConnectorId
    ? store.connectors.find((c) => c.id === store.selectedConnectorId) || null
    : null;
  const selected = store.shapes.filter((s) => store.selectedIds.includes(s.id));
  const single = selected.length === 1 ? selected[0] : null;
  const hasGroup = selected.some((s) => Boolean(s.groupId));

  return (
    <aside
      aria-label="Properties"
      className="fixed right-3 top-[68px] bottom-3 z-20 flex w-[252px] flex-col rounded-xl border border-[var(--prism-border)] bg-[var(--prism-surface)] shadow-sm overflow-hidden"
    >
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--prism-border)] px-3.5">
        <span className="font-display text-xs font-semibold text-[var(--prism-text)]">
          {selectedCon
            ? 'Connector'
            : selected.length > 1
            ? `${selected.length} Selected`
            : single
            ? `${single.type[0].toUpperCase()}${single.type.slice(1)}`
            : 'Canvas'}
        </span>

        {selectedCon ? (
          <button
            type="button"
            onClick={() => store.deleteConnector(selectedCon.id)}
            title="Delete connector"
            aria-label="Delete connector"
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[#FF5A5F] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        ) : (
          selected.length > 0 && (
            <div className="flex items-center gap-0.5">
              {single && (
                <button
                  type="button"
                  onClick={() => store.toggleLocked(single.id)}
                  title={single.locked ? 'Unlock' : 'Lock'}
                  aria-label={single.locked ? 'Unlock' : 'Lock'}
                  className={`flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--prism-surface-subtle)] cursor-pointer ${
                    single.locked ? 'text-[var(--prism-accent)]' : 'text-[var(--prism-text-muted)] hover:text-[var(--prism-text)]'
                  }`}
                >
                  {single.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                </button>
              )}
              <button
                type="button"
                onClick={store.duplicateSelected}
                title="Duplicate (Ctrl+D)"
                aria-label="Duplicate selection"
                className="flex h-6 w-6 items-center justify-center rounded text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={store.deleteSelected}
                title="Delete (Backspace)"
                aria-label="Delete selection"
                className="flex h-6 w-6 items-center justify-center rounded text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[#FF5A5F] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        )}
      </div>

      <div className="flex-1 overflow-y-auto prism-scroll p-3.5 space-y-4">
        {selectedCon ? (
          <div className="space-y-4">
            {/* Route Type */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[var(--prism-text-muted)]">Routing</span>
              <div className="grid grid-cols-3 gap-1">
                {(['curved', 'straight', 'orthogonal'] as ConnectorRoute[]).map((rt) => (
                  <button
                    key={rt}
                    type="button"
                    onClick={() => store.updateConnector(selectedCon.id, { route: rt })}
                    className={`rounded-lg border py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                      selectedCon.route === rt
                        ? 'border-[var(--prism-accent)] bg-[var(--prism-accent)]/12 text-[var(--prism-accent)]'
                        : 'border-[var(--prism-border)] text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)]'
                    }`}
                  >
                    {rt === 'orthogonal' ? 'Elbow' : rt}
                  </button>
                ))}
              </div>
            </div>

            {/* Label */}
            <div className="space-y-1.5 border-t border-[var(--prism-border)] pt-3">
              <label className="text-[11px] font-medium text-[var(--prism-text-muted)]">Label</label>
              <input
                type="text"
                value={selectedCon.label ?? ''}
                placeholder="Optional label…"
                onChange={(e) =>
                  store.updateConnector(selectedCon.id, { label: e.target.value || undefined })
                }
                className="w-full rounded-lg border border-[var(--prism-border)] bg-[var(--prism-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--prism-text)] outline-none focus:border-[var(--prism-accent)]"
              />
            </div>

            {/* Stroke Color & Style */}
            <div className="space-y-2 border-t border-[var(--prism-border)] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[var(--prism-text-muted)]">Color</span>
                <input
                  type="color"
                  value={selectedCon.stroke}
                  onChange={(e) =>
                    store.updateConnector(selectedCon.id, { stroke: e.target.value })
                  }
                  className="h-5 w-7 cursor-pointer rounded border border-[var(--prism-border)] bg-transparent p-0"
                />
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {['#5B5BF6', '#1C1C1E', '#FF5A5F', '#10B981', '#F59E0B'].map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => store.updateConnector(selectedCon.id, { stroke: color })}
                    className={`h-6 w-full rounded-md border cursor-pointer ${
                      selectedCon.stroke.toLowerCase() === color.toLowerCase()
                        ? 'ring-2 ring-[var(--prism-accent)] ring-offset-1 border-transparent'
                        : 'border-[var(--prism-border)]'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1 pt-1">
                {(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => store.updateConnector(selectedCon.id, { strokeStyle: st })}
                    className={`rounded-lg border py-1 text-[11px] capitalize cursor-pointer ${
                      selectedCon.strokeStyle === st
                        ? 'border-[var(--prism-accent)] bg-[var(--prism-accent)]/12 text-[var(--prism-accent)]'
                        : 'border-[var(--prism-border)] text-[var(--prism-text-muted)]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[11px] text-[var(--prism-text-muted)] w-12">Width</span>
                <input
                  type="range"
                  min={1}
                  max={8}
                  step={0.5}
                  value={selectedCon.strokeWidth}
                  onChange={(e) =>
                    store.updateConnector(selectedCon.id, { strokeWidth: Number(e.target.value) })
                  }
                  className="flex-1 accent-[var(--prism-accent)]"
                />
                <span className="w-7 text-right font-mono text-[11px] tabular-nums text-[var(--prism-text-muted)]">
                  {selectedCon.strokeWidth}
                </span>
              </div>
            </div>

            <div className="border-t border-[var(--prism-border)] pt-3">
              <SwitchRow
                label="Arrowhead"
                checked={selectedCon.arrowEnd}
                onToggle={() =>
                  store.updateConnector(selectedCon.id, { arrowEnd: !selectedCon.arrowEnd })
                }
              />
            </div>
          </div>
        ) : selected.length === 0 ? (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <SwitchRow label="Dot grid" checked={store.showGrid} onToggle={store.toggleGrid} />
              <SwitchRow label="Minimap" checked={store.showMinimap} onToggle={store.toggleMinimap} />
              <SwitchRow label="Rulers" checked={store.showRulers} onToggle={store.toggleRulers} />
              <SwitchRow label="Engine X-Ray" checked={store.xrayEnabled} onToggle={store.toggleXRay} />
            </div>

            <div className="border-t border-[var(--prism-border)] pt-3.5 space-y-2">
              <div className="text-[11px] font-medium text-[var(--prism-text-muted)]">Quick Actions</div>
              <button
                type="button"
                onClick={store.loadShowcaseScene}
                className="flex w-full items-center gap-2 rounded-lg border border-[var(--prism-border)] bg-[var(--prism-surface-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--prism-text)] hover:border-[var(--prism-accent)] transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--prism-accent)]" />
                Load Showcase Scene
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => exportPrismPng(store.shapes, store.connectors, 2)}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--prism-border)] py-1.5 text-[11px] font-medium text-[var(--prism-text)] hover:bg-[var(--prism-surface-subtle)] cursor-pointer"
                >
                  <ImageIcon className="h-3 w-3" />
                  PNG 2×
                </button>
                <button
                  type="button"
                  onClick={() => exportPrismSvg(store.shapes, store.connectors)}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--prism-border)] py-1.5 text-[11px] font-medium text-[var(--prism-text)] hover:bg-[var(--prism-surface-subtle)] cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  SVG
                </button>
              </div>
            </div>

            <div className="border-t border-[var(--prism-border)] pt-3.5 space-y-1.5 text-[11px] text-[var(--prism-text-muted)]">
              <div className="font-medium text-[var(--prism-text)] mb-1">Shortcuts</div>
              <div className="flex justify-between"><span>Commands</span><span className="font-mono">⌘K</span></div>
              <div className="flex justify-between"><span>Rect / Ellipse / Diamond</span><span className="font-mono">R / O / D</span></div>
              <div className="flex justify-between"><span>Line / Connector / Frame</span><span className="font-mono">L / A / F</span></div>
              <div className="flex justify-between"><span>Text / Pan</span><span className="font-mono">T / H</span></div>
              <div className="flex justify-between"><span>Group / Ungroup</span><span className="font-mono">⌘G / ⇧⌘G</span></div>
              <div className="flex justify-between"><span>Measure Distance</span><span className="font-mono">Alt + Hover</span></div>
              <div className="flex justify-between"><span>Engine X-Ray</span><span className="font-mono">⇧X</span></div>
              <div className="flex justify-between"><span>Undo / Redo</span><span className="font-mono">⌘Z / ⇧⌘Z</span></div>
              <div className="flex justify-between"><span>Fit / 100%</span><span className="font-mono">1 / 0</span></div>
            </div>
          </div>
        ) : (
          <>
            {/* Align & Distribute (multi-select) */}
            {selected.length >= 2 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[var(--prism-text-muted)]">
                    Align & Group
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={store.groupSelected}
                      title="Group (⌘G)"
                      className="flex h-6 w-6 items-center justify-center rounded text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)] cursor-pointer"
                    >
                      <Group className="h-3.5 w-3.5" />
                    </button>
                    {hasGroup && (
                      <button
                        type="button"
                        onClick={store.ungroupSelected}
                        title="Ungroup (⇧⌘G)"
                        className="flex h-6 w-6 items-center justify-center rounded text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)] cursor-pointer"
                      >
                        <Ungroup className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {[
                    { m: 'left' as const, icon: AlignStartVertical, title: 'Align left' },
                    { m: 'center' as const, icon: AlignCenterVertical, title: 'Align center H' },
                    { m: 'right' as const, icon: AlignEndVertical, title: 'Align right' },
                    { m: 'top' as const, icon: AlignStartHorizontal, title: 'Align top' },
                    { m: 'middle' as const, icon: AlignCenterHorizontal, title: 'Align middle V' },
                    { m: 'bottom' as const, icon: AlignEndHorizontal, title: 'Align bottom' },
                  ].map(({ m, icon: Icon, title }) => (
                    <button
                      key={m}
                      type="button"
                      title={title}
                      onClick={() => store.alignSelected(m)}
                      className="flex h-7 items-center justify-center rounded-md border border-[var(--prism-border)] text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)] cursor-pointer"
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
                {selected.length >= 3 && (
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => store.distributeSelected('h')}
                      className="flex items-center justify-center gap-1 rounded-md border border-[var(--prism-border)] py-1 text-[10.5px] text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)] cursor-pointer"
                    >
                      <AlignHorizontalDistributeCenter className="h-3 w-3" />
                      Distribute H
                    </button>
                    <button
                      type="button"
                      onClick={() => store.distributeSelected('v')}
                      className="flex items-center justify-center gap-1 rounded-md border border-[var(--prism-border)] py-1 text-[10.5px] text-[var(--prism-text-muted)] hover:bg-[var(--prism-surface-subtle)] hover:text-[var(--prism-text)] cursor-pointer"
                    >
                      <AlignVerticalDistributeCenter className="h-3 w-3" />
                      Distribute V
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Transform Readouts & Inputs */}
            {single && (
              <div className={`space-y-2 ${selected.length >= 2 ? 'border-t border-[var(--prism-border)] pt-3' : ''}`}>
                <div className="text-[11px] font-medium text-[var(--prism-text-muted)]">Transform</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['x', 'y', 'width', 'height'] as const).map((field) => (
                    <label
                      key={field}
                      className="flex items-center gap-1.5 rounded-lg border border-[var(--prism-border)] bg-[var(--prism-surface-subtle)] px-2 py-1"
                    >
                      <span className="w-3 text-[10px] font-semibold uppercase text-[var(--prism-text-muted)]">
                        {field[0]}
                      </span>
                      <input
                        type="number"
                        value={Math.round(single[field])}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isNaN(val)) return;
                          store.updateSelectedProps({ [field]: val });
                        }}
                        className="w-full bg-transparent font-mono text-xs tabular-nums text-[var(--prism-text)] outline-none"
                      />
                    </label>
                  ))}
                </div>
                <label className="flex items-center gap-2 rounded-lg border border-[var(--prism-border)] bg-[var(--prism-surface-subtle)] px-2 py-1">
                  <span className="text-[10px] font-semibold uppercase text-[var(--prism-text-muted)]">
                    Rot°
                  </span>
                  <input
                    type="number"
                    value={Math.round(single.rotation)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isNaN(val)) return;
                      store.updateSelectedProps({ rotation: ((val % 360) + 360) % 360 });
                    }}
                    className="w-full bg-transparent font-mono text-xs tabular-nums text-[var(--prism-text)] outline-none"
                  />
                </label>
              </div>
            )}

            {/* Fill Color */}
            {selected.some((s) => s.type !== 'line') && (
              <div className="space-y-2 border-t border-[var(--prism-border)] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[var(--prism-text-muted)]">
                    {single?.type === 'text' ? 'Text Color' : 'Fill'}
                  </span>
                  <input
                    type="color"
                    value={selected[0].fill === 'transparent' ? '#ffffff' : selected[0].fill}
                    onChange={(e) => store.updateSelectedProps({ fill: e.target.value })}
                    className="h-5 w-7 cursor-pointer rounded border border-[var(--prism-border)] bg-transparent p-0"
                    aria-label="Pick fill color"
                  />
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {SWATCHES.map((color) => {
                    const active = selected[0].fill.toLowerCase() === color.toLowerCase();
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => store.updateSelectedProps({ fill: color })}
                        title={color}
                        className={`h-6 w-full rounded-md border cursor-pointer transition-transform hover:scale-105 ${
                          active
                            ? 'ring-2 ring-[var(--prism-accent)] ring-offset-1 border-transparent'
                            : 'border-[var(--prism-border)]'
                        }`}
                        style={{
                          background:
                            color === 'transparent'
                              ? 'repeating-conic-gradient(#d4d4d8 0% 25%, transparent 0% 50%) 50% / 8px 8px'
                              : color,
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* Stroke Color, Width & Style */}
            {selected.some((s) => s.type !== 'text') && (
              <div className="space-y-2 border-t border-[var(--prism-border)] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[var(--prism-text-muted)]">Stroke</span>
                  <input
                    type="color"
                    value={selected[0].stroke === 'transparent' ? '#1c1c1e' : selected[0].stroke}
                    onChange={(e) => store.updateSelectedProps({ stroke: e.target.value })}
                    className="h-5 w-7 cursor-pointer rounded border border-[var(--prism-border)] bg-transparent p-0"
                    aria-label="Pick stroke color"
                  />
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {SWATCHES.slice(2, 7).map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => store.updateSelectedProps({ stroke: color })}
                      className={`h-6 w-full rounded-md border cursor-pointer ${
                        selected[0].stroke.toLowerCase() === color.toLowerCase()
                          ? 'ring-2 ring-[var(--prism-accent)] ring-offset-1 border-transparent'
                          : 'border-[var(--prism-border)]'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  {(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => store.updateSelectedProps({ strokeStyle: st })}
                      className={`rounded-md border py-1 text-[10.5px] capitalize cursor-pointer ${
                        (selected[0].strokeStyle ?? 'solid') === st
                          ? 'border-[var(--prism-accent)] bg-[var(--prism-accent)]/12 text-[var(--prism-accent)]'
                          : 'border-[var(--prism-border)] text-[var(--prism-text-muted)]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-[11px] text-[var(--prism-text-muted)] w-12">Width</span>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={0.5}
                    value={selected[0].strokeWidth}
                    onChange={(e) =>
                      store.updateSelectedProps({ strokeWidth: Number(e.target.value) })
                    }
                    className="flex-1 accent-[var(--prism-accent)]"
                  />
                  <span className="w-7 text-right font-mono text-[11px] tabular-nums text-[var(--prism-text-muted)]">
                    {selected[0].strokeWidth}
                  </span>
                </div>
              </div>
            )}

            {/* Appearance: Opacity & Corner Radius */}
            <div className="space-y-2 border-t border-[var(--prism-border)] pt-3">
              <div className="text-[11px] font-medium text-[var(--prism-text-muted)]">Appearance</div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[var(--prism-text-muted)] w-12">Opacity</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={selected[0].opacity ?? 1}
                  onChange={(e) =>
                    store.updateSelectedProps({ opacity: Number(e.target.value) })
                  }
                  className="flex-1 accent-[var(--prism-accent)]"
                />
                <span className="w-8 text-right font-mono text-[11px] tabular-nums text-[var(--prism-text-muted)]">
                  {Math.round((selected[0].opacity ?? 1) * 100)}%
                </span>
              </div>
              {selected.some((s) => s.type === 'rectangle' || s.type === 'frame') && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[var(--prism-text-muted)] w-12">Radius</span>
                  <input
                    type="range"
                    min={0}
                    max={48}
                    step={1}
                    value={selected[0].cornerRadius ?? (selected[0].type === 'frame' ? 12 : 6)}
                    onChange={(e) =>
                      store.updateSelectedProps({ cornerRadius: Number(e.target.value) })
                    }
                    className="flex-1 accent-[var(--prism-accent)]"
                  />
                  <span className="w-8 text-right font-mono text-[11px] tabular-nums text-[var(--prism-text-muted)]">
                    {selected[0].cornerRadius ?? (selected[0].type === 'frame' ? 12 : 6)}
                  </span>
                </div>
              )}
            </div>

            {/* Label / Text Content */}
            {single && single.type !== 'line' && (
              <div className="space-y-2 border-t border-[var(--prism-border)] pt-3">
                <label className="block text-[11px] font-medium text-[var(--prism-text-muted)]">
                  {single.type === 'text' ? 'Text Content' : single.type === 'frame' ? 'Frame Title' : 'Label'}
                </label>
                {single.type === 'text' ? (
                  <textarea
                    rows={2}
                    value={single.text ?? ''}
                    onChange={(e) => store.updateSelectedProps({ text: e.target.value })}
                    className="w-full resize-none rounded-lg border border-[var(--prism-border)] bg-[var(--prism-surface-subtle)] p-2 text-xs text-[var(--prism-text)] outline-none focus:border-[var(--prism-accent)]"
                  />
                ) : (
                  <input
                    type="text"
                    value={single.type === 'frame' ? single.name ?? '' : single.text ?? ''}
                    placeholder={single.type === 'frame' ? 'Frame title' : 'Optional label…'}
                    onChange={(e) =>
                      single.type === 'frame'
                        ? store.updateSelectedProps({ name: e.target.value })
                        : store.updateSelectedProps({ text: e.target.value })
                    }
                    className="w-full rounded-lg border border-[var(--prism-border)] bg-[var(--prism-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--prism-text)] outline-none focus:border-[var(--prism-accent)]"
                  />
                )}
                {single.type === 'text' && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[var(--prism-text-muted)] w-12">Size</span>
                    <input
                      type="number"
                      min={8}
                      max={120}
                      value={single.fontSize ?? 22}
                      onChange={(e) =>
                        store.updateSelectedProps({
                          fontSize: Math.max(8, Math.min(120, Number(e.target.value) || 20)),
                        })
                      }
                      className="flex-1 rounded-lg border border-[var(--prism-border)] bg-[var(--prism-surface-subtle)] px-2 py-1 font-mono text-xs tabular-nums outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
