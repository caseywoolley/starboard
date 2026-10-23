"use client";

import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  useSortable,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { OmnibarToken } from "@/types/omnibar";
import { OmnibarPill } from "./omnibar-pill";
import { JoinToggle, type PillListProps } from "./omnibar-pill-list";
import { Fragment } from "react";

function SortablePill({ token, editing, ...props }: Omit<PillListProps, "tokens" | "editingId" | "pendingKeys" | "onMove"> & {
  token: OmnibarToken;
  editing: boolean;
  pendingKey?: string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: token.id,
    disabled: editing,
  });
  return (
    <div
      ref={setNodeRef}
      className="inline-flex"
      style={{
        // Translate only (no sortable scale distortion); lift the active pill
        // with a slight scale + shadow instead of fading it to a ghost.
        transform: CSS.Translate.toString(transform),
        transition: isDragging ? "none" : transition,
        opacity: editing ? 0.5 : 1,
        zIndex: isDragging ? 30 : undefined,
        position: "relative",
        scale: isDragging ? "1.05" : undefined,
        boxShadow: isDragging ? "0 8px 24px rgba(0,0,0,0.35)" : undefined,
        borderRadius: 9999,
        cursor: editing ? "text" : isDragging ? "grabbing" : "grab",
        touchAction: "none",
      }}
      {...attributes}
      {...listeners}
    >
      <OmnibarPill token={token} editing={editing} {...props} />
    </div>
  );
}

export default function SortablePills({ tokens, editingId, pendingKeys, onMove, ...pillProps }: PillListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) onMove(String(active.id), String(over.id));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={tokens.map((t) => t.id)} strategy={horizontalListSortingStrategy}>
        {tokens.map((token, index) => (
          <Fragment key={token.id}>
            <JoinToggle tokens={tokens} index={index} onUpdate={pillProps.onUpdate} glassStyle={pillProps.glassStyle} />
            <SortablePill
              token={token}
              editing={editingId === token.id}
              pendingKey={pendingKeys[token.id]}
              {...pillProps}
            />
          </Fragment>
        ))}
      </SortableContext>
    </DndContext>
  );
}
