"use client";

import { lazy, Suspense } from "react";
import type { OmnibarToken } from "@/types/omnibar";
import type { OmnibarParam, OmnibarParamOption } from "@/lib/omnibar-parameters";
import { OmnibarPill } from "./omnibar-pill";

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

function StaticPills(props: PillListProps) {
  const { tokens, editingId, pendingKeys } = props;
  return (
    <>
      {tokens.map((token) => (
        <div key={token.id} className="inline-flex" style={{ opacity: editingId === token.id ? 0.5 : 1 }}>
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
