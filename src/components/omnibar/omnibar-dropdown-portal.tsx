"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Above every overlay in the app: the search modal (z-40), the unsaved-changes
 * prompt and the save dialog (z-50), and the confirm dialog (z-60).
 */
export const OMNIBAR_DROPDOWN_Z = 70;

/** Viewport rect of the element a dropdown is anchored to. */
export type AnchorRect = { top: number; left: number; right: number; width: number };

/**
 * Tracks the viewport rect of `anchor` while `open`.
 *
 * The omnibar lives inside the search modal, whose panels create stacking
 * contexts (`backdrop-filter`) and whose parents are `fixed`. A dropdown that
 * stays in that subtree is painted under the modal's own panels, so it is
 * portaled to <body> and positioned with `position: fixed` instead.
 */
export function useAnchorRect(open: boolean, anchor: React.RefObject<HTMLElement | null>): AnchorRect | null {
  const [rect, setRect] = useState<AnchorRect | null>(null);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const el = anchor.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setRect({ top: r.bottom, left: r.left, right: r.right, width: r.width });
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, anchor]);

  return rect;
}

/**
 * Renders a dropdown into <body> so it stacks above the search modal.
 *
 * `data-omnibar-dropdown` marks it as part of the search bar, so a click
 * inside it is never treated as a click outside the omnibar.
 */
export function OmnibarDropdownPortal({
  rect,
  align = "left",
  offset = 0,
  testId,
  children,
}: {
  rect: AnchorRect | null;
  /** "left" stretches the dropdown to the anchor's width, "right" right-aligns it to the anchor. */
  align?: "left" | "right";
  /** Gap between the anchor and the dropdown. */
  offset?: number;
  testId?: string;
  children: React.ReactNode;
}) {
  // The rect is measured in an effect, so it only exists on the client:
  // nothing is portaled while server-rendering.
  if (!rect) return null;

  const style: React.CSSProperties =
    align === "right"
      ? { position: "fixed", top: rect.top + offset, right: Math.max(0, window.innerWidth - rect.right) }
      : { position: "fixed", top: rect.top + offset, left: rect.left, width: rect.width };

  return createPortal(
    <div data-omnibar-dropdown="" data-testid={testId} style={{ ...style, zIndex: OMNIBAR_DROPDOWN_Z }}>
      {children}
    </div>,
    document.body,
  );
}
