"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { OmnibarToken, DisplayElement } from "@/types/omnibar";

type OmnibarPillProps = {
  token: OmnibarToken;
  onUpdate: (updated: OmnibarToken) => void;
  onRemove: (id: string) => void;
  isFocused: boolean;
  onFocus: () => void;
  glassStyle?: {
    isLight: boolean;
    contentBg: string;
    cardBg: string;
    cardHoverBg: string;
    text: string;
    textSecondary: string;
    border: string;
  };
};

function getLabel(token: OmnibarToken): string {
  switch (token.type) {
    case "text-search":
      return token.field === "global"
        ? token.value
        : `${token.field}: ${token.value}`;
    case "date-filter":
      return `${token.dateField}: ${token.label}`;
    case "numeric-range": {
      const min = token.min ?? "*";
      const max = token.max ?? "*";
      return `${token.field === "visit_count" ? "visits" : token.field}: ${min}-${max}`;
    }
    case "source-filter":
      return `source: ${token.sources.join(", ")}`;
    case "tag-filter":
      return `tag: ${token.tags.join(", ")}`;
    case "sort":
      return `sort: ${token.field}`;
    case "view-setting":
      return `${token.setting}: ${token.value}`;
    case "rating-filter": {
      const rMin = token.min ?? "*";
      const rMax = token.max ?? "*";
      return `rating: ${rMin}-${rMax}`;
    }
    case "display-elements":
      return `${token.negated ? "hide" : "show"}: ${token.elements.join(", ")}${token.only ? " only" : ""}`;
  }
}

function isNegatable(
  token: OmnibarToken,
): token is Extract<
  OmnibarToken,
  { negated: boolean }
> {
  return "negated" in token;
}

function getBorderColor(isLight: boolean, color: string): string {
  const map: Record<string, string> = {
    blue:    isLight ? "border-blue-500/70"  : "border-blue-400/60",
    purple:  isLight ? "border-purple-500/70" : "border-purple-400/60",
    orange:  isLight ? "border-orange-500/70" : "border-orange-400/60",
    red:     isLight ? "border-red-500/70"    : "border-red-400/60",
    emerald: isLight ? "border-emerald-500/70": "border-emerald-400/60",
  };
  return map[color] ?? map.emerald;
}

function getColorClasses(token: OmnibarToken, isLight: boolean): string {
  const bg = "bg-transparent";
  let border: string;
  if (token.type === "sort") {
    border = getBorderColor(isLight, "blue");
  } else if (token.type === "view-setting") {
    border = getBorderColor(isLight, "purple");
  } else if (token.type === "display-elements") {
    border = getBorderColor(isLight, "orange");
  } else if (isNegatable(token) && token.negated) {
    border = getBorderColor(isLight, "red");
  } else {
    border = getBorderColor(isLight, "emerald");
  }
  return `${bg} ${border}`;
}

export function OmnibarPill({
  token,
  onUpdate,
  onRemove,
  isFocused,
  onFocus,
  glassStyle,
}: OmnibarPillProps) {
  const [hovered, setHovered] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: token.id });
  const style = { transform: CSS.Transform.toString(transform), transition };

  const isLight = glassStyle?.isLight ?? false;
  const colorClasses = getColorClasses(token, isLight);
  const focusOutline = isFocused ? "outline-2 outline-blue-400/60 outline-offset-1" : "outline-0";
  const cardBg = glassStyle?.cardBg;
  const cardHoverBg = glassStyle?.cardHoverBg;

  const toggleNegation = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isNegatable(token)) {
      onUpdate({ ...token, negated: !token.negated });
    }
  };

  const toggleSortDirection = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (token.type === "sort") {
      onUpdate({
        ...token,
        direction: token.direction === "asc" ? "desc" : "asc",
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      onRemove(token.id);
    }
    if ((e.key === "n" || e.key === "-") && isNegatable(token)) {
      e.preventDefault();
      onUpdate({ ...token, negated: !token.negated });
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={{
        ...style,
        background: hovered ? (cardHoverBg ?? undefined) : (cardBg ?? undefined),
        backdropFilter: "none",
        textShadow: "none",
        color: glassStyle?.text ?? "inherit",
      }}
      {...attributes}
      {...listeners}
      tabIndex={0}
      onFocus={onFocus}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onKeyDown={handleKeyDown}
      className={`text-[12px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 cursor-grab select-none transition-colors ${colorClasses} ${focusOutline}`}
    >
      {/* Negation toggle for filter tokens */}
      {isNegatable(token) && (
        <button
          type="button"
          onClick={toggleNegation}
          onPointerDown={(e) => e.stopPropagation()}
          className="opacity-60 hover:opacity-100 transition-opacity leading-none"
          aria-label={token.negated ? "Include filter" : "Exclude filter"}
        >
          {token.negated ? "\u2212" : "+"}
        </button>
      )}

      {/* Show/Hide toggle for display-elements */}
      {token.type === "display-elements" && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onUpdate({ ...token, negated: !token.negated });
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="font-bold text-[11px] leading-none hover:opacity-80 transition-opacity"
          aria-label={token.negated ? "Show elements" : "Hide elements"}
        >
          {token.negated ? "+" : "\u2212"}
        </button>
      )}

      {/* Sort direction toggle */}
      {token.type === "sort" && (
        <button
          type="button"
          onClick={toggleSortDirection}
          onPointerDown={(e) => e.stopPropagation()}
          className="font-bold text-[15px] leading-none hover:opacity-80 transition-opacity"
          aria-label="Toggle sort direction"
        >
          {token.direction === "asc" ? "^" : "\u25BE"}
        </button>
      )}

      <span className="truncate max-w-[160px]">{getLabel(token)}</span>

      {/* Close button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove(token.id);
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className="opacity-40 hover:opacity-100 transition-opacity leading-none ml-0.5"
        aria-label="Remove filter"
      >
        &times;
      </button>
    </div>
  );
}
