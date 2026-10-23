"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { GlassTheme } from "@/lib/glass-theme";
import { useModalPresence } from "@/hooks/use-modal-presence";

/** In-app replacement for window.confirm, styled like the other Starboard dialogs. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  destructive = true,
  glass,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  glass: GlassTheme;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onCancel]);

  const presence = useModalPresence(open, { title, message });
  if (!presence.mounted || typeof document === "undefined") return null;
  const shown = presence.content;

  return createPortal(
    <div
      className="sb-modal-backdrop fixed inset-0 z-[60] flex items-center justify-center"
      data-state={presence.state}
      style={{ background: "rgba(0,0,0,0.5)" }}
      onPointerDown={open ? onCancel : undefined}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="confirm-dialog"
        data-state={presence.state}
        className="sb-modal-panel rounded-2xl p-6 w-full max-w-sm mx-4"
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          background: glass.panelBg,
          border: `1px solid ${glass.panelBorder}`,
          boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
          textShadow: "none",
        }}
      >
        <h3 id={titleId} className="text-[15px] font-semibold mb-2" style={{ color: glass.panelText }}>{shown.title}</h3>
        {shown.message && <p className="text-[13px] mb-5" style={{ color: glass.panelTextSecondary }}>{shown.message}</p>}
        <div className="flex gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="sb-focus flex-1 py-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer"
            style={{ background: glass.panelInputBg, color: glass.panelText, border: `1px solid ${glass.panelInputBorder}` }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-testid="confirm-dialog-confirm"
            onClick={onConfirm}
            className="sb-focus flex-1 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer"
            style={destructive
              ? { background: "#dc2626", color: "#fff", border: "1px solid #b91c1c" }
              : { background: "#2563eb", color: "#fff", border: "1px solid #1d4ed8" }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
