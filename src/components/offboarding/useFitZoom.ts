"use client";

import { useCallback, useEffect, useState } from "react";

/** CSS pixels in 210 mm, the width of an A4 page. */
export const A4_WIDTH_PX = (210 / 25.4) * 96;

/**
 * Zoom factor that fits an A4 page into the observed container. The container is tracked
 * with a callback ref, so it is measured as soon as it appears, even when it is rendered
 * after a loading state.
 */
export function useFitZoom<T extends HTMLElement>(padding = 32, max = 1) {
  const [element, setElement] = useState<T | null>(null);
  const [zoom, setZoom] = useState(1);
  const ref = useCallback((node: T | null) => setElement(node), []);

  useEffect(() => {
    if (!element) return;
    const update = () => {
      const available = element.clientWidth - padding;
      if (available > 0) setZoom(Math.max(0.3, Math.min(max, available / A4_WIDTH_PX)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, padding, max]);

  return { ref, zoom };
}
