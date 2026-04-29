"use client";

import { useState } from "react";

type Option = {
  id: string;
  label: string;
  icon: string;
  value: number;
  sortOrder: number;
};

type Props = {
  options: Option[];
  value: number | null;
  onChange: (value: number) => void;
  size?: "sm" | "md";
};

export function FacetRating({ options, value, onChange, size = "md" }: Props) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const sorted = [...options].sort((a, b) => a.sortOrder - b.sortOrder);
  const isToggle = sorted.length === 2;
  const isBinary = isToggle && sorted.some((o) => o.value <= 0) && sorted.some((o) => o.value > 0);

  const selectedIdx = value !== null
    ? sorted.findIndex((o) => o.value === value)
    : -1;

  const iconSize = size === "sm" ? "text-[16px]" : "text-[22px]";
  const gap = size === "sm" ? "gap-1" : "gap-1.5";

  // For star-like scales: fill up to selected
  const isProgressive = sorted.length > 2 && sorted.every((o, i) =>
    i === 0 || o.value >= sorted[i - 1].value
  );

  if (isBinary) {
    const activeOpt = value !== null ? sorted.find((o) => o.value === value) : null;
    return (
      <div className={`flex items-center ${gap}`}>
        {sorted.map((opt) => {
          const isActive = activeOpt?.id === opt.id;
          return (
            <button
              key={opt.id}
              onClick={() => onChange(isActive ? sorted.find((o) => o.id !== opt.id)!.value : opt.value)}
              className={`${iconSize} transition-all duration-150 hover:scale-110 px-1 py-0.5 rounded-md`}
              style={{
                opacity: isActive ? 1 : 0.3,
                filter: isActive ? "none" : "grayscale(0.8)",
                background: isActive ? "var(--sb-bg-active)" : "transparent",
              }}
              title={opt.label}
            >
              {opt.icon}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={`flex items-center ${gap}`}
      onMouseLeave={() => setHoveredIdx(null)}
    >
      {sorted.map((opt, idx) => {
        const isFilled = isProgressive
          ? (hoveredIdx !== null ? idx <= hoveredIdx : idx <= selectedIdx)
          : (hoveredIdx !== null ? idx === hoveredIdx : idx === selectedIdx);

        return (
          <button
            key={opt.id}
            onClick={() => onChange(opt.value)}
            onMouseEnter={() => setHoveredIdx(idx)}
            className={`${iconSize} transition-all duration-100 hover:scale-110`}
            style={{
              opacity: isFilled ? 1 : 0.25,
              filter: isFilled ? "none" : "grayscale(0.6)",
              transform: hoveredIdx === idx ? "scale(1.15)" : undefined,
            }}
            title={opt.label}
          >
            {opt.icon}
          </button>
        );
      })}
    </div>
  );
}

export function FacetBadge({
  name,
  color,
  numericValue,
  type,
}: {
  name: string;
  color?: string | null;
  numericValue?: number | null;
  type: string;
}) {
  const badgeColor = color || "var(--sb-accent)";

  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium"
      style={{
        background: `color-mix(in srgb, ${badgeColor} 12%, transparent)`,
        color: badgeColor,
        border: `1px solid color-mix(in srgb, ${badgeColor} 20%, transparent)`,
      }}
    >
      {name}
      {type !== "tag" && numericValue !== null && numericValue !== undefined && (
        <span className="opacity-70">{numericValue}</span>
      )}
    </span>
  );
}
