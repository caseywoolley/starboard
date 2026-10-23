"use client";

import { useState, useRef, useLayoutEffect, useId } from "react";
import { useModalPresence } from "@/hooks/use-modal-presence";

type SaveCollectionModalProps = {
  open: boolean;
  initialName?: string;
  isEditing: boolean;
  /** Committed filter pills in the current search. */
  filterCount?: number;
  /** Links the current search matches. */
  matchCount?: number;
  onSave: (name: string) => Promise<void>;
  /** Editing only: leave the original collection alone and create a new one. */
  onSaveAsNew?: (name: string) => Promise<void>;
  onClose: () => void;
  glassStyle?: {
    bg: string;
    border: string;
    blur: number;
    shadow: string;
    contentBg: string;
    isLight: boolean;
    text: string;
    textSecondary: string;
    panelBg?: string;
    panelBorder?: string;
    panelText?: string;
    panelTextSecondary?: string;
    panelInputBg?: string;
    panelInputBorder?: string;
  };
};

export function SaveCollectionModal({
  open,
  initialName,
  isEditing,
  filterCount,
  matchCount,
  onSave,
  onSaveAsNew,
  onClose,
  glassStyle,
}: SaveCollectionModalProps) {
  const [name, setName] = useState(initialName ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const hintId = useId();

  // Layout effect, not rAF: keys typed the instant the dialog opens must land in the input.
  useLayoutEffect(() => {
    if (!open) return;
    setName(initialName ?? "");
    setError(null);
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [open, initialName]);

  const presence = useModalPresence(open);
  if (!presence.mounted) return null;

  const trimmed = name.trim();

  const run = async (fn: (name: string) => Promise<void>) => {
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      await fn(trimmed);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the collection. Try again.");
    } finally {
      setSaving(false);
    }
  };

  // Opaque panel colors: a translucent, backdrop-blurred dialog over the live
  // (masked, virtualized) results was hard to read and repainted/flickered.
  const isLight = glassStyle?.isLight ?? false;
  const text = glassStyle?.panelText ?? (isLight ? "#1a1a2e" : "#e2e8f0");
  const textSecondary = glassStyle?.panelTextSecondary ?? (isLight ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.7)");
  const border = glassStyle?.panelBorder ?? (isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.12)");
  const inputBg = glassStyle?.panelInputBg ?? (isLight ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.05)");
  const inputBorder = isLight ? "rgba(0,0,0,0.18)" : "rgba(255,255,255,0.16)";

  const summary = [
    filterCount !== undefined ? `${filterCount} ${filterCount === 1 ? "filter" : "filters"}` : null,
    matchCount !== undefined ? `${matchCount} ${matchCount === 1 ? "link" : "links"}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <div
      className="sb-modal-backdrop fixed inset-0 z-50 flex items-center justify-center"
      data-state={presence.state}
      style={{ background: "rgba(0,0,0,0.5)" }}
      onPointerDown={open ? onClose : undefined}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hintId}
        data-testid="save-card-dialog"
        data-state={presence.state}
        className="sb-modal-panel rounded-2xl p-6 w-full max-w-sm mx-4"
        style={{
          background: glassStyle?.panelBg ?? (isLight ? "#f8f9fa" : "#111620"),
          border: `1px solid ${border}`,
          boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
          textShadow: "none",
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          run(onSave);
        }}
      >
        <h3 id={titleId} className="text-[15px] font-semibold mb-1" style={{ color: text }}>
          {isEditing ? "Update collection" : "Save as new collection"}
        </h3>
        {summary && (
          <p className="text-[12px] mb-3" style={{ color: textSecondary }}>
            {summary}
          </p>
        )}
        <label className="block text-[11px] font-medium mb-1.5" style={{ color: textSecondary }}>
          Collection name
          <input
            ref={inputRef}
            type="text"
            name="card-name"
            value={name}
            onChange={(e) => { setName(e.target.value); setError(null); }}
            placeholder="e.g. Reading list"
            autoComplete="off"
            maxLength={120}
            aria-invalid={!!error}
            className="mt-1.5 w-full rounded-lg px-3 py-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60"
            style={{
              background: inputBg,
              color: text,
              border: `1px solid ${error ? "rgba(239,68,68,0.6)" : inputBorder}`,
            }}
          />
        </label>
        {error && (
          <p role="alert" className="text-[12px] mb-2" style={{ color: "#f87171" }}>
            {error}
          </p>
        )}
        <p id={hintId} className="text-[11px] mb-4" style={{ color: textSecondary }}>
          Enter to {isEditing ? "update" : "save"} · Esc to go back
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="sb-focus flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors"
            style={{ background: inputBg, color: text, border: `1px solid ${border}` }}
          >
            Cancel
          </button>
          {isEditing && onSaveAsNew && (
            <button
              type="button"
              onClick={() => run(onSaveAsNew)}
              disabled={saving || !trimmed}
              className="sb-focus flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors disabled:opacity-50"
              style={{ background: inputBg, color: text, border: `1px solid ${border}` }}
            >
              Save as new
            </button>
          )}
          <button
            type="submit"
            disabled={saving || !trimmed}
            className="sb-focus flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors"
            style={{
              background: trimmed ? "#2563eb" : inputBg,
              color: trimmed ? "#fff" : textSecondary,
              border: `1px solid ${trimmed ? "#1d4ed8" : border}`,
              opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? "Saving…" : isEditing ? "Update" : "Save"}
          </button>
        </div>
      </form>
    </div>
  );
}
