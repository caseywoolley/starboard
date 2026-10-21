"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DisplaySettings } from "@/types/index";
import type { DisplayElement } from "@/types/omnibar";
import { SHOW_FIELDS, SORT_OPTIONS, shownElements, type SortChoice } from "@/lib/display-tokens";
import { OmnibarDropdownPortal, useAnchorRect } from "./omnibar-dropdown-portal";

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

const ACCENT = "#3b82f6";

function palette(isLight?: boolean) {
  return {
    on: isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.16)",
    fgOn: isLight ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.95)",
    fgOff: isLight ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.62)",
    track: isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)",
    item: isLight ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.9)",
    divider: isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)",
  };
}

export function OmnibarDisplayControls({ display, onSet, onSetShown, sort, onSetSort, isLight, testIdPrefix = "", sizeClassName = "" }: {
  display: DisplaySettings;
  onSet: (setting: "viewMode" | "size", value: string) => void;
  /** When set, a "Show" menu toggles which link details are displayed. */
  onSetShown?: (elements: DisplayElement[]) => void;
  /** When set (with `onSetSort`), a "Sort by" menu picks the result order. */
  sort?: SortChoice;
  onSetSort?: (sort: SortChoice) => void;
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
      {sort && onSetSort && <SortMenu sort={sort} onSetSort={onSetSort} isLight={isLight} />}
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
        <Chevron />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 z-50 rounded-xl p-1.5 border flex flex-col gap-1.5"
          style={menuSurface(isLight)}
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

/** Closes a popover on outside mousedown or Escape (Escape doesn't also leave search). */
function useDismiss(open: boolean, isInside: (target: Node) => boolean, close: () => void) {
  // The menus are portaled to <body>, so "inside" spans the trigger and the
  // menu itself. The predicate is kept in a ref so the listeners stay stable.
  const isInsideRef = useRef(isInside);
  useEffect(() => { isInsideRef.current = isInside; }, [isInside]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (isInsideRef.current(e.target as Node)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      close();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey, true); };
  }, [open, close]);
}

function menuSurface(isLight?: boolean): React.CSSProperties {
  return {
    background: isLight ? "#ffffff" : "#111620",
    borderColor: isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.12)",
    boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
    textShadow: "none",
  };
}

function MenuHeading({ color, children }: { color: string; children: React.ReactNode }) {
  return <div className="px-2 pt-0.5 pb-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color }}>{children}</div>;
}

function Chevron() {
  return <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 3.5 5 6.5 8 3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function SortMenu({ sort, onSetSort, isLight }: {
  sort: SortChoice;
  onSetSort: (sort: SortChoice) => void;
  isLight?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, (target) => !!ref.current?.contains(target) || !!menuRef.current?.contains(target), close);
  const rect = useAnchorRect(open, ref);
  const { on, fgOn, fgOff, track, item, divider } = palette(isLight);
  const current = SORT_OPTIONS.find((o) => o.field === sort.field) ?? SORT_OPTIONS[0];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="sort-by"
        title={`Sort by ${current.label.toLowerCase()} · ${current[sort.direction].toLowerCase()}`}
        onClick={() => setOpen((o) => !o)}
        className="h-6 pl-2 pr-1.5 flex items-center gap-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap"
        style={{ background: open ? on : track, color: open ? fgOn : fgOff }}
      >
        <svg viewBox="0 0 12 12" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden>
          {sort.direction === "desc" ? <path d="M2 3h8M2 6h5.5M2 9h3" /> : <path d="M2 3h3M2 6h5.5M2 9h8" />}
        </svg>
        Sort
        <Chevron />
      </button>
      {open && (
        <OmnibarDropdownPortal rect={rect} align="right" offset={8}>
          <div ref={menuRef} role="menu" aria-label="Sort by" data-testid="sort-menu" className="w-52 rounded-xl p-1.5 border" style={menuSurface(isLight)}>
            <MenuHeading color={fgOff}>Sort by</MenuHeading>
            {SORT_OPTIONS.map((o) => {
              const checked = o.field === sort.field;
              return (
                <button
                  key={o.field}
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  data-testid={`sort-${o.field}`}
                  onClick={() => onSetSort({ field: o.field, direction: checked ? sort.direction : o.initial })}
                  className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left text-[12px] cursor-pointer transition-colors hover:bg-[var(--menu-hover)]"
                  style={{ color: item, ["--menu-hover" as string]: track }}
                >
                  <span aria-hidden className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
                    {checked && <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none" stroke={ACCENT} strokeWidth="1.8"><path d="M2 5.2 4.2 7.4 8 3" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                  </span>
                  {o.label}
                </button>
              );
            })}
            <div className="h-px my-1" style={{ background: divider }} />
            <div role="radiogroup" aria-label="Sort direction" className="flex rounded-md p-0.5" style={{ background: track }}>
              {(["desc", "asc"] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  role="radio"
                  aria-checked={sort.direction === dir}
                  data-testid={`sort-dir-${dir}`}
                  onClick={() => onSetSort({ field: sort.field, direction: dir })}
                  className="flex-1 h-6 px-1.5 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap"
                  style={{ background: sort.direction === dir ? on : "transparent", color: sort.direction === dir ? fgOn : fgOff }}
                >
                  {current[dir]}
                </button>
              ))}
            </div>
          </div>
        </OmnibarDropdownPortal>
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
  const menuRef = useRef<HTMLDivElement>(null);
  const { on, fgOn, fgOff, track, item, divider } = palette(isLight);
  const shown = shownElements(display);
  const allShown = shown.length === SHOW_FIELDS.length;
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, (target) => !!ref.current?.contains(target) || !!menuRef.current?.contains(target), close);
  const rect = useAnchorRect(open, ref);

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
        <Chevron />
      </button>
      {open && (
        <OmnibarDropdownPortal rect={rect} align="right" offset={8}>
          <div
            ref={menuRef}
            role="menu"
            aria-label="Show link details"
            data-testid="show-menu"
            className="w-52 rounded-xl p-1.5 border"
            style={menuSurface(isLight)}
          >
            <MenuHeading color={fgOff}>Show</MenuHeading>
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
                  style={{ color: item, ["--show-hover" as string]: track }}
                >
                  <span
                    aria-hidden
                    className="w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border"
                    style={{
                      background: checked ? ACCENT : "transparent",
                      borderColor: checked ? ACCENT : isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.35)",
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
            <div className="h-px my-1" style={{ background: divider }} />
            <button
              type="button"
              data-testid="show-all-toggle"
              onClick={() => onSetShown(allShown ? [] : SHOW_FIELDS.map((f) => f.element))}
              className="w-full px-2 py-1.5 rounded-lg text-left text-[12px] cursor-pointer transition-colors hover:bg-[var(--show-hover)]"
              style={{ color: fgOff, ["--show-hover" as string]: track }}
            >
              {allShown ? "Show none" : "Show all"}
            </button>
          </div>
        </OmnibarDropdownPortal>
      )}
    </div>
  );
}
