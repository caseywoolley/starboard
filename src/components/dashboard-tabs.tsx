"use client";

import { useEffect, useRef, useState } from "react";
import type { GlassTheme } from "@/lib/glass-theme";
import type { Dashboard } from "@/lib/dashboards";

type Props = {
  dashboards: Dashboard[];
  activeId: string;
  glass: GlassTheme;
  cardCounts: Record<string, number>;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  /** Dashboard a dragged collection is hovering over (drop target highlight). */
  dropTarget?: string | null;
};

/** Every tab sits on its own glass surface so it stays legible over any background image. */
function tabStyle(glass: GlassTheme, active: boolean, drop: boolean): React.CSSProperties {
  const activeBg = glass.isLight ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.2)";
  const idleBg = glass.isLight ? "rgba(255,255,255,0.55)" : "rgba(11,14,20,0.55)";
  return {
    background: drop ? "rgba(59,130,246,0.35)" : active ? activeBg : idleBg,
    fontWeight: active ? 600 : 500,
    border: `1px solid ${drop ? "rgba(96,165,250,0.9)" : active ? glass.btnBorder : glass.isLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.12)"}`,
    color: drop ? "#fff" : active ? glass.text : glass.btnText,
    boxShadow: drop ? "0 0 0 3px rgba(59,130,246,0.35)" : undefined,
    backdropFilter: `blur(${glass.blur}px)`,
    WebkitBackdropFilter: `blur(${glass.blur}px)`,
    textShadow: "none",
    transform: drop ? "scale(1.06)" : undefined,
    transition: "background-color 120ms, transform 120ms, box-shadow 120ms",
  };
}

/** Page switcher: click to switch, double-click to rename, × to delete, + to add. */
export function DashboardTabs({ dashboards, activeId, glass, cardCounts, onSelect, onCreate, onRename, onDelete, dropTarget = null }: Props) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (renaming) inputRef.current?.select(); }, [renaming]);

  const commit = () => {
    if (renaming && draft.trim()) onRename(renaming, draft.trim());
    setRenaming(null);
  };
  const single = dashboards.length === 1;

  return (
    <nav role="tablist" aria-label="Dashboards" data-testid="dashboard-tabs" className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
      {dashboards.map((d, i) => {
        const active = d.id === activeId;
        return (
          <div
            key={d.id}
            role="tab"
            aria-selected={active}
            data-dashboard-id={d.id}
            title={`${d.name} · ${cardCounts[d.id] ?? 0} collections${i < 9 ? ` (Alt+${i + 1})` : ""} · double-click to rename`}
            onClick={() => onSelect(d.id)}
            onDoubleClick={() => { setRenaming(d.id); setDraft(d.name); }}
            className="group flex items-center gap-1 h-7 pl-3 pr-2 rounded-full text-[12px] font-medium cursor-pointer select-none transition-colors shrink-0"
            style={tabStyle(glass, active, dropTarget === d.id)}
          >
            {renaming === d.id ? (
              <input
                ref={inputRef}
                aria-label="Dashboard name"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") commit();
                  if (e.key === "Escape") setRenaming(null);
                }}
                onClick={(e) => e.stopPropagation()}
                maxLength={60}
                className="bg-transparent outline-none border-none text-[12px] w-[10ch]"
                style={{ color: glass.text }}
              />
            ) : (
              <span className="truncate max-w-[160px]">{d.name}</span>
            )}
            {!single && renaming !== d.id && (
              <button
                type="button"
                aria-label={`Delete ${d.name}`}
                onClick={(e) => { e.stopPropagation(); onDelete(d.id); }}
                className={`w-4 h-4 rounded-full flex items-center justify-center text-[11px] leading-none transition-opacity ${active ? "opacity-60 hover:opacity-100" : "opacity-0 group-hover:opacity-60"}`}
              >
                ×
              </button>
            )}
          </div>
        );
      })}
      <button
        type="button"
        aria-label="New dashboard"
        title="New dashboard"
        data-testid="new-dashboard"
        onClick={onCreate}
        className="h-7 w-7 rounded-full flex items-center justify-center text-[16px] leading-none shrink-0 cursor-pointer transition-opacity hover:opacity-80"
        style={tabStyle(glass, false, false)}
      >
        +
      </button>
    </nav>
  );
}
