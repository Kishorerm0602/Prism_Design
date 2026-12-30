import React, { useEffect, useRef } from 'react';
import { usePrismStore } from '@/src/store/usePrismStore';
import { PrismCanvas } from '@/src/ui/PrismCanvas';
import { TopToolbar } from '@/src/ui/TopToolbar';
import { LayersSidebar } from '@/src/ui/LayersSidebar';
import { PropertiesPanel } from '@/src/ui/PropertiesPanel';
import { Minimap } from '@/src/ui/Minimap';
import { Rulers } from '@/src/ui/Rulers';
import { XRayHud } from '@/src/ui/XRayHud';
import { CommandPalette } from '@/src/ui/CommandPalette';

export default function App() {
  const init = usePrismStore((s) => s.init);
  const ready = usePrismStore((s) => s.ready);
  const containerSizeRef = useRef({ width: 1200, height: 800 });

  useEffect(() => {
    init();
  }, [init]);

  if (!ready) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[var(--prism-canvas)] text-[var(--prism-text)]">
        <span className="font-display text-sm font-semibold tracking-tight opacity-70">
          Loading PRISM…
        </span>
      </div>
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[var(--prism-canvas)]">
      <PrismCanvas containerSizeRef={containerSizeRef} />
      <Rulers />
      <TopToolbar containerSizeRef={containerSizeRef} />
      <LayersSidebar />
      <PropertiesPanel />
      <Minimap containerSizeRef={containerSizeRef} />
      <XRayHud />
      <CommandPalette containerSizeRef={containerSizeRef} />
    </main>
  );
}
