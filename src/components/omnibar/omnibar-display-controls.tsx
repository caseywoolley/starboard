"use client";

import type { DisplaySettings } from "@/types/index";

const VIEWS: Array<{ value: DisplaySettings["viewMode"]; label: string; icon: React.ReactNode }> = [
  {
    value: "list",
    label: "Rows",
    icon: <path d="M2 3.5h10M2 7h10M2 10.5h10" strokeLinecap="round" />,
  },
  {
    value: "cards",
    label: "Cards",
    icon: <><rect x="2" y="2" width="4" height="4" rx="1" /><rect x="8" y="2" width="4" height="4" rx="1" /><rect x="2" y="8" width="4" height="4" rx="1" /><rect x="8" y="8" width="4" height="4" rx="1" /></>,
  },
  {
    value: "masonry",
    label: "Masonry",
    icon: <><rect x="2" y="2" width="4" height="6" rx="1" /><rect x="8" y="2" width="4" height="3" rx="1" /><rect x="2" y="10" width="4" height="2" rx="1" /><rect x="8" y="7" width="4" height="5" rx="1" /></>,
  },
];

const SIZES: Array<{ value: NonNullable<DisplaySettings["size"]>; label: string; name: string }> = [
  { value: "sm", label: "S", name: "Small" },
  { value: "md", label: "M", name: "Medium" },
  { value: "lg", label: "L", name: "Large" },
];

export function OmnibarDisplayControls({ display, onSet, isLight }: {
  display: DisplaySettings;
  onSet: (setting: "viewMode" | "size", value: string) => void;
  isLight?: boolean;
}) {
  const on = isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.16)";
  const fgOn = isLight ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.95)";
  const fgOff = isLight ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.45)";
  const track = isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)";
  const segment = (active: boolean): React.CSSProperties => ({ background: active ? on : "transparent", color: active ? fgOn : fgOff });

  return (
    <div className="flex items-center gap-1.5 shrink-0" onMouseDown={(e) => e.preventDefault()}>
      <div role="radiogroup" aria-label="View" className="flex rounded-md p-0.5" style={{ background: track }}>
        {VIEWS.map((v) => (
          <button
            key={v.value}
            type="button"
            role="radio"
            aria-checked={display.viewMode === v.value}
            aria-label={v.label}
            title={v.label}
            data-testid={`view-${v.value}`}
            onClick={() => onSet("viewMode", v.value)}
            className="w-6 h-5 flex items-center justify-center rounded cursor-pointer transition-colors"
            style={segment(display.viewMode === v.value)}
          >
            <svg viewBox="0 0 14 14" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">{v.icon}</svg>
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Size" className="flex rounded-md p-0.5" style={{ background: track }}>
        {SIZES.map((s) => (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={display.size === s.value}
            aria-label={s.name}
            title={s.name}
            data-testid={`size-${s.value}`}
            onClick={() => onSet("size", s.value)}
            className="w-5 h-5 flex items-center justify-center rounded text-[10px] font-semibold cursor-pointer transition-colors"
            style={segment(display.size === s.value)}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
