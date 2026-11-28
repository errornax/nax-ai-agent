"use client";

import type { HTMLAttributes } from "react";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "text" | "title" | "block" | "circle";
  width?: string;
}

/**
 * Loading placeholder. Uses a restrained shimmer rather than a spinner so a
 * page can show structure while data arrives.
 */
export function Skeleton({ variant = "text", width, className = "", ...props }: SkeletonProps) {
  const base =
    variant === "circle"
      ? "h-10 w-10 rounded-full"
      : variant === "title"
        ? "h-6 w-40 rounded-md"
        : variant === "block"
          ? "h-24 w-full rounded-[10px]"
          : "h-3.5 w-full rounded-[4px]";

  return (
    <div
      className={`nx-skeleton ${base} ${className}`}
      style={width ? { width } : undefined}
      aria-hidden
      {...props}
    />
  );
}

export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: lines }).map((_, index) => (
        <Skeleton
          key={index}
          width={index === lines - 1 ? "60%" : "100%"}
        />
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="flex gap-4">
          {Array.from({ length: columns }).map((__, columnIndex) => (
            <Skeleton
              key={columnIndex}
              width={columnIndex === columns - 1 ? "30%" : "22%"}
              className="h-4"
            />
          ))}
        </div>
      ))}
    </div>
  );
}
