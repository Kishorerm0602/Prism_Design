import React, { useEffect, useState } from 'react';
import { ScanSearch } from 'lucide-react';
import { RenderStats } from '@/src/engine/types';
import { latestRenderStatsRef, usePrismStore } from '@/src/store/usePrismStore';

export const XRayHud: React.FC = () => {
  const xrayEnabled = usePrismStore((s) => s.xrayEnabled);
  const leftOpen = usePrismStore((s) => s.leftOpen);
  const [stats, setStats] = useState<RenderStats>(() => latestRenderStatsRef.current);

  useEffect(() => {
    if (!xrayEnabled) return;
    setStats({ ...latestRenderStatsRef.current });
    const id = setInterval(() => {
      setStats({ ...latestRenderStatsRef.current });
    }, 150);
    return () => clearInterval(id);
  }, [xrayEnabled]);

  if (!xrayEnabled) return null;

  return (
    <div
      className={`fixed bottom-3 z-20 rounded-xl border border-[var(--prism-accent)]/40 bg-[var(--prism-surface)]/95 px-3 py-2 shadow-sm backdrop-blur-sm transition-all duration-150 ${
        leftOpen ? 'left-[260px]' : 'left-3'
      }`}
      aria-label="Engine X-Ray live render metrics"
    >
      <div className="flex items-center gap-1.5 pb-1.5 mb-1.5 border-b border-[var(--prism-border)]">
        <ScanSearch className="h-3.5 w-3.5 text-[var(--prism-accent)]" />
        <span className="font-display text-[11px] font-semibold text-[var(--prism-text)]">
          Engine X-Ray
        </span>
      </div>
      <div className="grid grid-cols-3 gap-x-4 gap-y-1 font-mono text-[10.5px] tabular-nums">
        <div>
          <span className="text-[var(--prism-text-muted)]">drawn </span>
          <span className="font-semibold text-[var(--prism-text)]">
            {stats.drawnShapes}/{stats.totalShapes}
          </span>
        </div>
        <div>
          <span className="text-[var(--prism-text-muted)]">culled </span>
          <span className="font-semibold text-[#FF5A5F]">{stats.culledShapes}</span>
        </div>
        <div>
          <span className="text-[var(--prism-text-muted)]">cells </span>
          <span className="font-semibold text-[var(--prism-accent)]">{stats.activeCells}</span>
        </div>
        <div>
          <span className="text-[var(--prism-text-muted)]">edges </span>
          <span className="font-semibold text-[var(--prism-text)]">{stats.connectorsCount}</span>
        </div>
        <div>
          <span className="text-[var(--prism-text-muted)]">paint </span>
          <span className="font-semibold text-[var(--prism-text)]">{stats.frameTimeMs}ms</span>
        </div>
        <div>
          <span className="text-[var(--prism-text-muted)]">zoom </span>
          <span className="font-semibold text-[var(--prism-text)]">{stats.zoomPct}%</span>
        </div>
      </div>
    </div>
  );
};
