"use client";

import type { OmnibarParam, OmnibarParamOption } from "@/lib/omnibar-parameters";

type GlassStyle = {
  isLight: boolean;
  bg: string;
  contentBg: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted?: string;
  blur?: number;
  shadow?: string;
};

const CATEGORY_INFO: Record<string, { label: string; color: string }> = {
  display: { label: "Display", color: "rgb(168,85,247)" },
  filter:  { label: "Filter",  color: "rgb(16,185,129)" },
  sort:    { label: "Sort",    color: "rgb(59,130,246)" },
};

function panelStyle(glass?: GlassStyle): React.CSSProperties {
  return {
    background: glass?.bg ?? "rgba(11,14,20,0.8)",
    backdropFilter: glass ? `blur(${glass.blur ?? 16}px)` : "blur(16px)",
    WebkitBackdropFilter: glass ? `blur(${glass.blur ?? 16}px)` : "blur(16px)",
    borderColor: glass?.border ?? "rgba(255,255,255,0.1)",
    boxShadow: glass?.shadow,
    // The omnibar lives inside a header that sets an inherited text-shadow;
    // reset it here so dropdown text (especially subheadings) stays crisp.
    textShadow: "none",
  };
}

type KeyDropdownProps = {
  options: OmnibarParam[];
  selectedIndex: number;
  onSelect: (param: OmnibarParam) => void;
  onHover: (index: number) => void;
  glassStyle?: GlassStyle;
};

type ValueDropdownProps = {
  options: OmnibarParamOption[];
  selectedIndex: number;
  onSelect: (option: OmnibarParamOption) => void;
  onHover: (index: number) => void;
  glassStyle?: GlassStyle;
};

export function OmnibarKeyDropdown(props: KeyDropdownProps | ValueDropdownProps) {
  if (props.options.length === 0) return null;

  // Flat list for value suggestions
  if ('value' in props.options[0]) {
    const { options, selectedIndex, onSelect, onHover, glassStyle } = props as ValueDropdownProps;
    return (
      <div className="absolute left-0 right-0 z-50 rounded-b-xl p-3 border border-t-0" style={panelStyle(glassStyle)}>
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

  // Grouped view for key suggestions
  const { options, selectedIndex, onSelect, onHover, glassStyle } = props as KeyDropdownProps;
  const groups: Record<string, OmnibarParam[]> = { display: [], filter: [], sort: [] };
  for (const opt of options) groups[opt.category]?.push(opt);

  return (
    <div className="absolute left-0 right-0 z-50 rounded-b-xl p-3 border border-t-0 space-y-2" style={panelStyle(glassStyle)}>
      <div className="max-h-[300px] overflow-y-auto -mx-3 -mb-3">
        {[...new Set(options.map((o) => o.category))].map((cat) => {
          const items = groups[cat];
          if (!items || items.length === 0) return null;
          const info = CATEGORY_INFO[cat];
          return (
            <div key={cat} className="px-3 pt-2 pb-1">
              <div
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide mb-1"
                style={{ color: glassStyle?.text ?? "#e2e8f0" }}
              >
                <span
                  className="inline-block w-2 h-2 rounded-full shrink-0"
                  style={{ background: info.color }}
                />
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
