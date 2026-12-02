"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export function ScrollToEnd({ className, children, watch }: { className?: string; children: ReactNode; watch: number }) {
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = container.current;
    if (node) node.scrollLeft = node.scrollWidth;
  }, [watch]);
  return <div className={className} ref={container}>{children}</div>;
}
