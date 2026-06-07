"use client";

import type { OmnibarParam, OmnibarParamOption } from "@/lib/omnibar-parameters";

type GlassStyle = {
  isLight: boolean;
  contentBg: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted?: string;
  blur?: number;
  shadow?: string;
};

const CATEGORY_INFO: Record<string, { label: string; color: string }> = {
  display: { label: "Display", color: "rgba(168,85,247,0.6)" },
  filter:  { label: "Filter",  color: "rgba(16,185,129,0.6)" },
  sort:    { label: "Sort",    color: "rgba(59,130,246,0.6)" },
};

function panelStyle(glass?: GlassStyle): React.CSSProperties {
  return {
    background: glass?.contentBg ?? "rgba(11,14,20,0.95)",
    backdropFilter: glass ? `blur(${glass.blur ?? 16}px)` : "blur(16px)",
    WebkitBackdropFilter: glass ? `blur(${glass.blur ?? 16}px)` : "blur(16px)",
    borderColor: glass?.border ?? "rgba(255,255,255,0.1)",
    boxShadow: glass?.shadow,
  };
}

// ---- Grouped key dropdown ----

type KeyDropdownProps = {
  options: OmnibarParam[];
  selectedIndex: number;
  onSelect: (param: OmnibarParam) => void;
  onHover: (index: number) => void;
  glassStyle?: GlassStyle;
};

export function OmnibarKeyDropdown({ options, selectedIndex, onSelect, onHover, glassStyle }: KeyDropdownProps) {
  if (options.length === 0) return null;

  const groups: Record<string, OmnibarParam[]> = { display: [], filter: [], sort: [] };
  for (const opt of options) groups[opt.category]?.push(opt);

  return (
    <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl p-3 border space-y-2" style={panelStyle(glassStyle)}>
      <div className="max-h-[300px] overflow-y-auto -mx-3 -mb-3">
        {(["display", "filter", "sort"] as const).map((cat) => {
          const items = groups[cat];
          if (!items || items.length === 0) return null;
          const info = CATEGORY_INFO[cat];
          return (
            <div key={cat} className="px-3 pt-2 pb-1">
              <div
                className="text-[11px] font-semibold uppercase tracking-wide mb-1"
                style={{ color: info.color }}
              >
                {info.label}
              </div>
              {items.map((opt) => {
                const flatIdx = options.indexOf(opt);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    className="w-full flex items-center gap-3 px-3 py-2 text-left transition-colors rounded-lg"
                    style={{
                      background: flatIdx === selectedIndex
                        ? (glassStyle?.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)")
                        : "transparent",
                      color: glassStyle?.text ?? "#e2e8f0",
                    }}
                    onMouseDown={(e) => { e.preventDefault(); onSelect(opt); }}
                    onMouseEnter={() => onHover(flatIdx)}
                  >
                    <span className="text-[12px] font-semibold shrink-0">{opt.label}</span>
                    <span
                      className="text-[10px] uppercase tracking-wider ml-auto shrink-0"
                      style={{ color: glassStyle?.isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.25)" }}
                    >
                      {opt.placeholder}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---- Value dropdown ----

type ValueDropdownProps = {
  options: OmnibarParamOption[];
  selectedIndex: number;
  onSelect: (option: OmnibarParamOption) => void;
  onHover: (index: number) => void;
  glassStyle?: GlassStyle;
};

export function OmnibarValueDropdown({ options, selectedIndex, onSelect, onHover, glassStyle }: ValueDropdownProps) {
  if (options.length === 0) return null;
  return (
    <div className="absolute left-0 top-full z-50 mt-1 min-w-[160px] rounded-xl p-3 border" style={panelStyle(glassStyle)}>
      <div
        className="text-[11px] font-semibold uppercase tracking-wide mb-1"
        style={{ color: glassStyle?.isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.35)" }}
      >
        Value
      </div>
      <div className="max-h-[220px] overflow-y-auto -mx-3 -mb-3">
        {options.map((opt, i) => (
          <button
            key={opt.value}
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 text-left transition-colors rounded-lg"
            style={{
              background: i === selectedIndex
                ? (glassStyle?.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)")
                : "transparent",
              color: glassStyle?.text ?? "#e2e8f0",
            }}
            onMouseDown={(e) => { e.preventDefault(); onSelect(opt); }}
            onMouseEnter={() => onHover(i)}
          >
            <span className="text-[12px]">{opt.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
