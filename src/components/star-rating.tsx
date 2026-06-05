"use client";

import { useId, useState, useCallback } from "react";

const STAR_PATH =
  "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z";

const EMPTY_FILL = "rgba(255,255,255,0.08)";

const safeCSS = typeof CSS !== "undefined" ? CSS.escape.bind(CSS) : (s: string) => s;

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
  const instanceId = useId();
  const gradientId = `star-grad-${instanceId}`;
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

  const displayValue = hoverIndex !== null ? hoverIndex + 1 : value;

  return (
    <div
      className={className}
      style={{ display: "inline-flex", alignItems: "center", gap }}
      onMouseLeave={handleMouseLeave}
    >
      <style>{`
        @keyframes star-bounce-${safeCSS(instanceId)} {
          0% { transform: scale(1); }
          50% { transform: scale(1.25); }
          100% { transform: scale(1); }
        }
      `}</style>

      {Array.from({ length: 5 }, (_, i) => {
        const filled = i < displayValue;
        const bouncing = bouncingIndex === i;

        return (
          <svg
            key={i}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            style={{
              cursor: isInteractive ? "pointer" : "default",
              flexShrink: 0,
              animation: bouncing
                ? `star-bounce-${safeCSS(instanceId)} 200ms ease-out`
                : undefined,
            }}
            onClick={
              isInteractive ? (e) => handleClick(e, i) : undefined
            }
            onMouseEnter={
              isInteractive ? () => handleMouseEnter(i) : undefined
            }
          >
            <defs>
              <linearGradient
                id={`${gradientId}-${i}`}
                x1="0"
                y1="1"
                x2="0"
                y2="0"
              >
                <stop offset="0%" stopColor="#d97706" />
                <stop offset="100%" stopColor="#fbbf24" />
              </linearGradient>
            </defs>
            <path
              d={STAR_PATH}
              fill={filled ? `url(#${gradientId}-${i})` : emptyColor}
              stroke="none"
            />
          </svg>
        );
      })}
    </div>
  );
}
