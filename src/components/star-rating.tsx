"use client";

import { useState, useCallback } from "react";

const STAR_PATH =
  "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z";

const EMPTY_FILL = "rgba(255,255,255,0.18)";

// Translucent amber used to preview stars that will be added or removed on hover.
const CHANGING_FILL = "rgba(251,191,36,0.45)";

// Shared SVG gradient — render <StarRatingDefs /> ONCE at the app root instead
// of 5 <defs> + a <style> block per rating widget (hundreds of duplicated DOM
// nodes with virtualized lists). Bounce keyframes live in globals.css.
const SHARED_GRADIENT_ID = "sb-star-grad";

export function StarRatingDefs() {
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden focusable="false">
      <defs>
        <linearGradient id={SHARED_GRADIENT_ID} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#fbbf24" />
        </linearGradient>
      </defs>
    </svg>
  );
}

type StarRatingProps = {
  value: number;
  onChange?: (value: number) => void;
  size?: number;
  readOnly?: boolean;
  gap?: number;
  emptyColor?: string;
  className?: string;
};

export function StarRating({
  value,
  onChange,
  size = 14,
  readOnly = false,
  gap = 1,
  emptyColor = EMPTY_FILL,
  className,
}: StarRatingProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [bouncingIndex, setBouncingIndex] = useState<number | null>(null);

  const isInteractive = !!onChange && !readOnly;

  const handleClick = useCallback(
    (e: React.MouseEvent, starIndex: number) => {
      e.stopPropagation();
      e.preventDefault();
      if (!onChange) return;

      const newValue = value === starIndex + 1 ? 0 : starIndex + 1;
      onChange(newValue);

      setBouncingIndex(starIndex);
      setTimeout(() => setBouncingIndex(null), 200);
    },
    [onChange, value],
  );

  const handleMouseEnter = useCallback(
    (starIndex: number) => {
      if (isInteractive) setHoverIndex(starIndex);
    },
    [isInteractive],
  );

  const handleMouseLeave = useCallback(() => {
    if (isInteractive) setHoverIndex(null);
  }, [isInteractive]);

  const hovering = hoverIndex !== null;
  // hoverIndex === -1 means the zero-rating zone to the left of the stars.
  const displayValue = hovering ? hoverIndex + 1 : value;

  return (
    <div
      className={className}
      style={{ display: "inline-flex", alignItems: "center", gap }}
      onMouseLeave={handleMouseLeave}
    >
      {isInteractive && (
        // Clickable zero-rating zone to the left — clears the rating to 0.
        <div
          style={{
            width: Math.max(6, size * 0.4),
            height: size,
            cursor: "pointer",
            flexShrink: 0,
          }}
          onClick={(e) => handleClick(e, -1)}
          onMouseEnter={() => handleMouseEnter(-1)}
        />
      )}
      {Array.from({ length: 5 }, (_, i) => {
        const filled = i < displayValue;
        const bouncing = bouncingIndex === i;

        // While hovering, stars that differ between the current value and the
        // previewed value are "changing" (being added or removed) — render
        // them in a lighter color so it's clear which stars will change.
        const lo = Math.min(value, displayValue);
        const hi = Math.max(value, displayValue);
        const changing = hovering && i >= lo && i < hi;

        const fill = changing
          ? CHANGING_FILL
          : filled
            ? `url(#${SHARED_GRADIENT_ID})`
            : emptyColor;

        return (
          <svg
            key={i}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            style={{
              cursor: isInteractive ? "pointer" : "default",
              flexShrink: 0,
              animation: bouncing ? "sb-star-bounce 200ms ease-out" : undefined,
            }}
            onClick={
              isInteractive ? (e) => handleClick(e, i) : undefined
            }
            onMouseEnter={
              isInteractive ? () => handleMouseEnter(i) : undefined
            }
          >
            <path d={STAR_PATH} fill={fill} stroke="none" />
          </svg>
        );
      })}
    </div>
  );
}
