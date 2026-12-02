"use client";

import { useLayoutEffect, useRef, useState } from "react";

export function ViewportPlaceholders({ kind }: { kind: "cards" | "ranking" }) {
  const grid = useRef<HTMLDivElement>(null);
  const sample = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);

  useLayoutEffect(() => {
    const element = grid.current!;
    const row = sample.current!;
    const scrollport = element.closest(".page-scroll");
    const measure = () => {
      const style = getComputedStyle(element);
      const columns = Number(style.getPropertyValue("--placeholder-columns")) || 1;
      const bottom = Math.min(window.innerHeight, scrollport?.getBoundingClientRect().bottom ?? Infinity);
      const space = bottom - row.getBoundingClientRect().top;
      const pitch = row.getBoundingClientRect().height + (parseFloat(style.rowGap) || 0);
      setCount(pitch > 0 ? Math.max(0, Math.ceil(space / pitch)) * columns : 0);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(row);
    if (scrollport) observer.observe(scrollport);
    const precedingContent = element.closest(".ranking")?.previousElementSibling ?? element.previousElementSibling;
    if (precedingContent) observer.observe(precedingContent);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const shape = kind === "cards" ? "loading-card" : "loading-ranking-row";
  return <div ref={grid} className={kind === "cards" ? "card-grid" : "loading-ranking"} aria-hidden="true">
    <div ref={sample} className={`${shape} loading-measure`} />
    {Array.from({ length: count }, (_, index) =>
      <div key={index} className={`loading-panel ${shape}`} />)}
  </div>;
}
