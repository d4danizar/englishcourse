"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ResponsiveContainer } from "recharts";

interface ChartFrameProps {
  height: number;
  className?: string;
  children: ReactNode;
}

/**
 * Client-safe wrapper around Recharts v3 ResponsiveContainer.
 * Defers chart mount until after client hydration & real DOM width measurement,
 * preventing the "width(-1) and height(-1) of chart should be greater than 0" warning.
 */
export default function ChartFrame({ height, className = "", children }: ChartFrameProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [initialWidth, setInitialWidth] = useState<number>(0);

  useEffect(() => {
    setMounted(true);

    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const rectWidth = Math.floor(el.getBoundingClientRect().width);
      if (rectWidth > 0) {
        setInitialWidth(rectWidth);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.floor(entry.contentRect.width);
          if (w > 0) {
            setInitialWidth((prev) => (prev === 0 ? w : prev));
          }
        }
      });
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, []);

  const isReady = mounted && initialWidth > 0;

  return (
    <div
      ref={containerRef}
      className={`w-full min-w-0 ${className}`.trim()}
      style={{ height, minHeight: height }}
    >
      {isReady ? (
        <ResponsiveContainer
          width="100%"
          height={height}
          minWidth={0}
          minHeight={height}
          initialDimension={{ width: initialWidth, height }}
        >
          {children}
        </ResponsiveContainer>
      ) : (
        <div
          className="w-full h-full rounded-xl bg-slate-50 animate-pulse"
          aria-hidden="true"
        />
      )}
    </div>
  );
}
