"use client";

import { useEffect, useRef, useState } from "react";
import type { DisplaySettings } from "@/types/index";
import type { DisplayElement } from "@/types/omnibar";
import { SHOW_FIELDS, shownElements } from "@/lib/display-tokens";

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

function palette(isLight?: boolean) {
  return {
    on: isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.16)",
    fgOn: isLight ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.95)",
    fgOff: isLight ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.5)",
    track: isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)",
  };
}

export function OmnibarDisplayControls({ display, onSet, onSetShown, isLight, testIdPrefix = "", sizeClassName = "" }: {
  display: DisplaySettings;
  onSet: (setting: "viewMode" | "size", value: string) => void;
  /** When set, a "Show" menu toggles which link details are displayed. */
  onSetShown?: (elements: DisplayElement[]) => void;
  isLight?: boolean;
  /** Distinguishes test ids when several control sets are on screen. */
  testIdPrefix?: string;
  /** Extra classes for the size group (e.g. hide it on narrow collection headers). */
  sizeClassName?: string;
}) {
  const { on, fgOn, fgOff, track } = palette(isLight);
  const segment = (active: boolean): React.CSSProperties => ({ background: active ? on : "transparent", color: active ? fgOn : fgOff });
  const size = display.size ?? display.faviconSize ?? "sm";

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
            data-testid={`${testIdPrefix}view-${v.value}`}
            onClick={() => onSet("viewMode", v.value)}
            className="w-6 h-5 flex items-center justify-center rounded cursor-pointer transition-colors"
            style={segment(display.viewMode === v.value)}
          >
            <svg viewBox="0 0 14 14" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">{v.icon}</svg>
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Size" className={`flex rounded-md p-0.5 ${sizeClassName}`} style={{ background: track }}>
        {SIZES.map((s) => (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={size === s.value}
            aria-label={s.name}
            title={s.name}
            data-testid={`${testIdPrefix}size-${s.value}`}
            onClick={() => onSet("size", s.value)}
            className="w-5 h-5 flex items-center justify-center rounded text-[10px] font-semibold cursor-pointer transition-colors"
            style={segment(size === s.value)}
          >
            {s.label}
          </button>
        ))}
      </div>
      {onSetShown && <ShowMenu display={display} onSetShown={onSetShown} isLight={isLight} />}
    </div>
  );
}

/** View + size in one popover, for headers too narrow for the segmented controls. */
export function CompactDisplayMenu({ display, onSet, isLight, testIdPrefix = "", className = "" }: {
  display: DisplaySettings;
  onSet: (setting: "viewMode" | "size", value: string) => void;
  isLight?: boolean;
  testIdPrefix?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { on, fgOn, fgOff, track } = palette(isLight);
  const size = display.size ?? display.faviconSize ?? "sm";
  const current = VIEWS.find((v) => v.value === display.viewMode) ?? VIEWS[1];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey, true); };
  }, [open]);

  const segment = (active: boolean): React.CSSProperties => ({ background: active ? on : "transparent", color: active ? fgOn : fgOff });

  return (
    <div ref={ref} className={`relative ${className}`} onMouseDown={(e) => e.preventDefault()}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`View: ${current.label}, size ${size.toUpperCase()}`}
        title="View and size"
        data-testid={`${testIdPrefix}display-menu`}
        onClick={() => setOpen((o) => !o)}
        className="h-6 px-1.5 flex items-center gap-1 rounded-md text-[10px] font-semibold cursor-pointer transition-colors"
        style={{ background: open ? on : track, color: open ? fgOn : fgOff }}
      >
        <svg viewBox="0 0 14 14" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">{current.icon}</svg>
        {size.toUpperCase()}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 z-50 rounded-lg p-1.5 border flex flex-col gap-1.5"
          style={{
            background: isLight ? "#ffffff" : "#111620",
            borderColor: isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.12)",
            boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
            textShadow: "none",
          }}
        >
          <div role="radiogroup" aria-label="View" className="flex rounded-md p-0.5" style={{ background: track }}>
            {VIEWS.map((v) => (
              <button key={v.value} type="button" role="radio" aria-checked={display.viewMode === v.value} aria-label={v.label} title={v.label}
                data-testid={`${testIdPrefix}menu-view-${v.value}`}
                onClick={() => onSet("viewMode", v.value)}
                className="w-7 h-6 flex items-center justify-center rounded cursor-pointer transition-colors" style={segment(display.viewMode === v.value)}>
                <svg viewBox="0 0 14 14" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">{v.icon}</svg>
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label="Size" className="flex rounded-md p-0.5" style={{ background: track }}>
            {SIZES.map((s) => (
              <button key={s.value} type="button" role="radio" aria-checked={size === s.value} aria-label={s.name} title={s.name}
                data-testid={`${testIdPrefix}menu-size-${s.value}`}
                onClick={() => onSet("size", s.value)}
                className="w-7 h-6 flex items-center justify-center rounded text-[10px] font-semibold cursor-pointer transition-colors" style={segment(size === s.value)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ShowMenu({ display, onSetShown, isLight }: {
  display: DisplaySettings;
  onSetShown: (elements: DisplayElement[]) => void;
  isLight?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { on, fgOn, fgOff, track } = palette(isLight);
  const shown = shownElements(display);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey, true); };
  }, [open]);

  const toggle = (el: (typeof SHOW_FIELDS)[number]["element"]) =>
    onSetShown(shown.includes(el) ? shown.filter((e) => e !== el) : [...shown, el]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="show-fields"
        title="Choose which link details to show"
        onClick={() => setOpen((o) => !o)}
        className="h-6 pl-2 pr-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors"
        style={{ background: open ? on : track, color: open ? fgOn : fgOff }}
      >
        Show
        <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 3.5 5 6.5 8 3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Show link details"
          data-testid="show-menu"
          className="absolute right-0 top-full mt-2 z-50 w-48 rounded-xl p-1.5 border"
          style={{
            background: isLight ? "#ffffff" : "#111620",
            borderColor: isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.12)",
            boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
            textShadow: "none",
          }}
        >
          {SHOW_FIELDS.map((f) => {
            const checked = shown.includes(f.element);
            return (
              <button
                key={f.element}
                type="button"
                role="menuitemcheckbox"
                aria-checked={checked}
                data-testid={`show-${f.element}`}
                onClick={() => toggle(f.element)}
                className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left text-[12px] cursor-pointer transition-colors hover:bg-[var(--show-hover)]"
                style={{ color: isLight ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.9)", ["--show-hover" as string]: track }}
              >
                <span
                  aria-hidden
                  className="w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border"
                  style={{
                    background: checked ? "#3b82f6" : "transparent",
                    borderColor: checked ? "#3b82f6" : isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.35)",
                  }}
                >
                  {checked && (
                    <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none" stroke="#fff" strokeWidth="1.8"><path d="M2 5.2 4.2 7.4 8 3" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  )}
                </span>
                {f.label}
              </button>
            );
          })}
          <div className="h-px my-1" style={{ background: isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)" }} />
          <button
            type="button"
            onClick={() => onSetShown(SHOW_FIELDS.map((f) => f.element))}
            className="w-full px-2 py-1 rounded-lg text-left text-[11px] cursor-pointer"
            style={{ color: fgOff }}
          >
            Show all
          </button>
        </div>
      )}
    </div>
  );
}
