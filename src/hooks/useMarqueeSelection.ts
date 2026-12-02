import { useCallback, useRef, useState } from 'react';
import type React from 'react';

export interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function useMarqueeSelection({
  containerRef,
  selectedIds,
  onChangeSelectedIds,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  selectedIds: Set<string>;
  onChangeSelectedIds: (next: Set<string>) => void;
}) {
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const suppressNextClickRef = useRef(false);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  const handleContainerMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (
        !target ||
        target.closest('[data-file-item-id]') ||
        target.closest('button') ||
        target.closest('input') ||
        target.closest('a')
      ) {
        return;
      }

      const startX = e.clientX;
      const startY = e.clientY;
      const additive = e.ctrlKey || e.metaKey;
      const baseSelection = additive ? new Set(selectedIdsRef.current) : new Set<string>();
      let moved = false;

      function onMouseMove(ev: MouseEvent) {
        if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
        moved = true;
        setMarquee({ x1: startX, y1: startY, x2: ev.clientX, y2: ev.clientY });

        const left = Math.min(startX, ev.clientX);
        const right = Math.max(startX, ev.clientX);
        const top = Math.min(startY, ev.clientY);
        const bottom = Math.max(startY, ev.clientY);

        const root = containerRef.current;
        if (!root) return;
        const next = new Set(baseSelection);
        root.querySelectorAll<HTMLElement>('[data-file-item-id]').forEach((node) => {
          const r = node.getBoundingClientRect();
          if (!(r.right < left || r.left > right || r.bottom < top || r.top > bottom) && node.dataset.fileItemId) {
            next.add(node.dataset.fileItemId);
          }
        });
        onChangeSelectedIds(next);
      }

      function onMouseUp() {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        setMarquee(null);
        if (moved) {
          suppressNextClickRef.current = true;
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 50);
        } else if (!additive && selectedIdsRef.current.size > 0) {
          onChangeSelectedIds(new Set());
        }
      }

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [containerRef, onChangeSelectedIds]
  );

  const marqueeStyle = marquee
    ? {
        left: Math.min(marquee.x1, marquee.x2),
        top: Math.min(marquee.y1, marquee.y2),
        width: Math.abs(marquee.x2 - marquee.x1),
        height: Math.abs(marquee.y2 - marquee.y1),
      }
    : null;

  return {
    marquee,
    marqueeStyle,
    suppressNextClickRef,
    handleContainerMouseDown,
  };
}
