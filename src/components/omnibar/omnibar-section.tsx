"use client";

import {
  DndContext,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { OmnibarToken } from "@/types/omnibar";
import { OmnibarPill } from "./omnibar-pill";
import type { AutocompleteOption } from "./omnibar-autocomplete";

const SECTION_INFO: Record<string, { label: string; color: string; emptyMessage: string }> = {
  display: { label: "Display", color: "rgba(168,85,247,0.6)", emptyMessage: "show/hide elements, switch views" },
  filter:  { label: "Filter",  color: "rgba(16,185,129,0.6)",  emptyMessage: "tags, sources, dates, text" },
  sort:    { label: "Sort",    color: "rgba(59,130,246,0.6)",  emptyMessage: "sort by date, title, visits" },
};

type OmnibarSectionProps = {
  section: "display" | "filter" | "sort";
  tokens: OmnibarToken[];
  autocompleteOptions: AutocompleteOption[];
  selectedAutocompleteIndex: number;
  onAutocompleteSelect: (option: AutocompleteOption) => void;
  onUpdate: (updated: OmnibarToken) => void;
  onRemove: (id: string) => void;
  onReorder: (section: string, activeId: string, overId: string) => void;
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

export function OmnibarSection({
  section,
  tokens,
  autocompleteOptions,
  selectedAutocompleteIndex,
  onAutocompleteSelect,
  onUpdate,
  onRemove,
  onReorder,
  glassStyle,
}: OmnibarSectionProps) {
  const info = SECTION_INFO[section];

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onReorder(section, active.id as string, over.id as string);
    }
  };

  return (
    <div
      className="rounded-xl p-3"
      style={{
        background: glassStyle?.contentBg ?? "rgba(255,255,255,0.03)",
        border: `1px solid ${glassStyle?.border ?? "rgba(255,255,255,0.08)"}`,
      }}
    >
      <div
        className="text-[11px] font-semibold uppercase tracking-wide mb-2"
        style={{ color: info.color }}
      >
        {info.label}
      </div>

      {tokens.length === 0 && autocompleteOptions.length === 0 ? (
        <div
          className="text-[11px] italic"
          style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.4)" }}
        >
          {info.emptyMessage}
        </div>
      ) : (
        <>
          {/* Active pills */}
          {tokens.length > 0 && (
            <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext
                items={tokens.map((t) => t.id)}
                strategy={horizontalListSortingStrategy}
              >
                <div className="flex flex-wrap gap-1.5">
                  {tokens.map((token) => (
                    <OmnibarPill
                      key={token.id}
                      token={token}
                      onUpdate={onUpdate}
                      onRemove={onRemove}
                      isFocused={false}
                      onFocus={() => {}}
                      glassStyle={glassStyle}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}

          {/* Autocomplete suggestion chips */}
          {autocompleteOptions.length > 0 && (
            <div
              className="flex flex-wrap gap-1.5 mt-2 pt-2"
              style={{
                borderTop: tokens.length > 0 ? `1px solid ${glassStyle?.border ?? "rgba(255,255,255,0.06)"}` : undefined,
              }}
            >
              {autocompleteOptions.map((opt, i) => (
                <button
                  key={opt.trigger}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onAutocompleteSelect(opt);
                  }}
                  className="text-[11px] px-2 py-0.5 rounded-md transition-colors"
                  style={{
                    background: i === selectedAutocompleteIndex
                      ? (glassStyle?.isLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.12)")
                      : (glassStyle?.isLight ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.05)"),
                    color: glassStyle?.text ?? "#e2e8f0",
                    border: i === selectedAutocompleteIndex
                      ? `1px solid ${info.color}`
                      : "1px solid transparent",
                  }}
                >
                  {opt.insertText}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
