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

function panelStyle(glass?: GlassStyle): React.CSSProperties {
  return {
    background: glass?.contentBg ?? "rgba(11,14,20,0.95)",
    backdropFilter: glass ? `blur(${glass.blur ?? 16}px)` : "blur(16px)",
    WebkitBackdropFilter: glass ? `blur(${glass.blur ?? 16}px)` : "blur(16px)",
    borderColor: glass?.border ?? "rgba(255,255,255,0.1)",
    boxShadow: glass?.shadow,
  };
}

// ---- Key dropdown ----

type KeyDropdownProps = {
  options: OmnibarParam[];
  selectedIndex: number;
  onSelect: (param: OmnibarParam) => void;
  onHover: (index: number) => void;
  glassStyle?: GlassStyle;
};

export function OmnibarKeyDropdown({ options, selectedIndex, onSelect, onHover, glassStyle }: KeyDropdownProps) {
  if (options.length === 0) return null;
  return (
    <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl overflow-hidden border" style={panelStyle(glassStyle)}>
      <div className="py-1 max-h-[280px] overflow-y-auto">
        {options.map((opt, i) => (
          <button
            key={opt.key}
            type="button"
            className="w-full flex items-center gap-3 px-3 py-2 text-left transition-colors"
            style={{
              background: i === selectedIndex ? (glassStyle?.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)") : "transparent",
              color: glassStyle?.text ?? "#e2e8f0",
            }}
            onMouseDown={(e) => { e.preventDefault(); onSelect(opt); }}
            onMouseEnter={() => onHover(i)}
          >
            <span className="text-[12px] font-semibold shrink-0">{opt.label}</span>
            <span className="text-[10px] uppercase tracking-wider ml-auto shrink-0" style={{ color: glassStyle?.isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.25)" }}>
              {opt.category}
            </span>
          </button>
        ))}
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
    <div className="absolute left-0 top-full z-50 mt-1 min-w-[160px] rounded-lg overflow-hidden border" style={panelStyle(glassStyle)}>
      <div className="py-1 max-h-[220px] overflow-y-auto">
        {options.map((opt, i) => (
          <button
            key={opt.value}
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 text-left transition-colors"
            style={{
              background: i === selectedIndex ? (glassStyle?.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)") : "transparent",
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
