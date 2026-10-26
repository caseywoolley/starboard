"use client";

import { lazy, Suspense } from "react";
import type { OmnibarToken } from "@/types/omnibar";
import type { OmnibarParam, OmnibarParamOption } from "@/lib/omnibar-parameters";
import { OmnibarPill } from "./omnibar-pill";
import { canJoinOr } from "@/lib/omnibar-compiler";

export type PillListProps = {
  tokens: OmnibarToken[];
  editingId: string | null;
  pendingKeys: Record<string, string>;
  onMove: (activeId: string, overId: string) => void;
  onUpdate: (updated: OmnibarToken) => void;
  onRemove: (id: string) => void;
  onStartEdit: (id: string) => void;
  onCommitEdit: () => void;
  glassStyle?: { isLight: boolean; bg: string; contentBg: string; cardBg: string; cardHoverBg: string; text: string; textSecondary: string; border: string; };
  dynamicSuggestions?: (param: OmnibarParam, query: string) => OmnibarParamOption[];
  dropdownPortalRef?: React.RefObject<HTMLDivElement | null>;
};

export function JoinToggle({ tokens, index, onUpdate, glassStyle }: {
  tokens: OmnibarToken[];
  index: number;
  onUpdate: (updated: OmnibarToken) => void;
  glassStyle?: PillListProps["glassStyle"];
}) {
  const token = tokens[index];
  if (token.type !== "tag-filter" || !canJoinOr(tokens[index - 1], token)) return null;
  const isOr = token.join === "or";
  return (
    <button
      type="button"
      data-testid="omnibar-join-toggle"
      onClick={() => onUpdate({ ...token, join: isOr ? undefined : "or" })}
      title={isOr ? "Match either tag — click for both" : "Match both tags — click for either"}
      className="self-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide transition-colors cursor-pointer"
      style={{
        color: isOr ? "#fbbf24" : glassStyle?.textSecondary ?? "rgba(255,255,255,0.45)",
        background: isOr ? "rgba(251,191,36,0.12)" : "transparent",
      }}
    >
      {isOr ? "or" : "and"}
    </button>
  );
}

function StaticPills(props: PillListProps) {
  const { tokens, editingId, pendingKeys } = props;
  return (
    <>
      {tokens.map((token, index) => (
        <div key={token.id} className="inline-flex gap-1.5" style={{ opacity: editingId === token.id ? 0.5 : 1, cursor: editingId === token.id ? "text" : "grab" }}>
          <JoinToggle tokens={tokens} index={index} onUpdate={props.onUpdate} glassStyle={props.glassStyle} />
          <OmnibarPill
            token={token}
            editing={editingId === token.id}
            pendingKey={pendingKeys[token.id]}
            onUpdate={props.onUpdate}
            onRemove={props.onRemove}
            onStartEdit={props.onStartEdit}
            onCommitEdit={props.onCommitEdit}
            glassStyle={props.glassStyle}
            dynamicSuggestions={props.dynamicSuggestions}
            dropdownPortalRef={props.dropdownPortalRef}
          />
        </div>
      ))}
    </>
  );
}

// Drag-to-reorder (dnd-kit) is only useful once pills exist, so it loads on
// demand; identical static pills render until the chunk arrives.
const SortablePills = lazy(() => import("./omnibar-sortable-pills"));

export function OmnibarPillList(props: PillListProps) {
  if (props.tokens.length === 0) return null;
  return (
    <Suspense fallback={<StaticPills {...props} />}>
      <SortablePills {...props} />
    </Suspense>
  );
}
