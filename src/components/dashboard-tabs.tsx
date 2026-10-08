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
  /** A collection is being dragged: other tabs advertise themselves as drop zones. */
  dragging?: boolean;
  /** Delete buttons only show in dashboard edit mode. */
  editMode?: boolean;
};

/** Every tab sits on its own glass surface so it stays legible over any background image. */
function tabStyle(glass: GlassTheme, active: boolean, drop: boolean, candidate: boolean): React.CSSProperties {
  const activeBg = glass.isLight ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.2)";
  const idleBg = glass.isLight ? "rgba(255,255,255,0.55)" : "rgba(11,14,20,0.55)";
  const idleBorder = glass.isLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.12)";
  return {
    background: drop ? "linear-gradient(180deg, rgba(59,130,246,0.55), rgba(37,99,235,0.45))" : active ? activeBg : idleBg,
    fontWeight: active ? 600 : 500,
    border: `1px ${candidate && !drop ? "dashed" : "solid"} ${drop ? "rgba(147,197,253,0.95)" : candidate ? "rgba(96,165,250,0.7)" : active ? glass.btnBorder : idleBorder}`,
    color: drop ? "#fff" : active ? glass.text : glass.btnText,
    boxShadow: drop ? "0 0 0 4px rgba(59,130,246,0.25), 0 8px 24px rgba(37,99,235,0.35)" : undefined,
    backdropFilter: `blur(${glass.blur}px)`,
    WebkitBackdropFilter: `blur(${glass.blur}px)`,
    textShadow: "none",
    transition: "background-color 150ms, box-shadow 150ms, border-color 150ms, padding 150ms, height 150ms",
  };
}

/** Page switcher: click to switch, double-click to rename, × to delete (edit mode), + to add. */
export function DashboardTabs({ dashboards, activeId, glass, cardCounts, onSelect, onCreate, onRename, onDelete, dropTarget = null, dragging = false, editMode = false }: Props) {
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
    // The padding gives the drop-target glow room inside the scroll container, which would otherwise clip it.
    <nav role="tablist" aria-label="Dashboards" data-testid="dashboard-tabs" data-dragging={dragging || undefined} className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar p-2.5 -m-2.5">
      {dashboards.map((d, i) => {
        const active = d.id === activeId;
        const candidate = dragging && !active;
        const drop = dropTarget === d.id;
        const showDelete = editMode && !single && renaming !== d.id && !dragging;
        return (
          <div
            key={d.id}
            role="tab"
            aria-selected={active}
            data-dashboard-id={d.id}
            data-drop-target={drop || undefined}
            title={`${d.name} · ${cardCounts[d.id] ?? 0} collections${i < 9 ? ` (Alt+${i + 1})` : ""} · double-click to rename`}
            onClick={() => onSelect(d.id)}
            onDoubleClick={() => { setRenaming(d.id); setDraft(d.name); }}
            className={`group flex items-center justify-center gap-1 rounded-full text-[12px] font-medium cursor-pointer select-none shrink-0 ${candidate ? "h-9 px-4" : showDelete ? "h-7 pl-3 pr-2" : "h-7 px-3"}`}
            style={tabStyle(glass, active, drop, candidate)}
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
              <span className="truncate max-w-[160px]">{drop ? `Move to ${d.name}` : d.name}</span>
            )}
            {showDelete && (
              <button
                type="button"
                aria-label={`Delete ${d.name}`}
                data-testid="delete-dashboard"
                onClick={(e) => { e.stopPropagation(); onDelete(d.id); }}
                className="w-5 h-5 -mr-0.5 rounded-full flex items-center justify-center text-[15px] leading-none cursor-pointer opacity-60 hover:opacity-100 transition-opacity hover:bg-[var(--tab-x-hover)]"
                style={{ ["--tab-x-hover" as string]: glass.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.14)" }}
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
        style={tabStyle(glass, false, false, false)}
      >
        +
      </button>
    </nav>
  );
}
