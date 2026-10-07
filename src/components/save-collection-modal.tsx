"use client";

import { useState, useRef, useLayoutEffect, useId } from "react";

type SaveCollectionModalProps = {
  open: boolean;
  initialName?: string;
  isEditing: boolean;
  /** Committed filter pills in the current search. */
  filterCount?: number;
  /** Links the current search matches. */
  matchCount?: number;
  onSave: (name: string) => Promise<void>;
  /** Editing only: leave the original card alone and create a new one. */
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

  if (!open) return null;

  const trimmed = name.trim();

  const run = async (fn: (name: string) => Promise<void>) => {
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      await fn(trimmed);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the card. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const text = glassStyle?.text ?? "#e2e8f0";
  const textSecondary = glassStyle?.textSecondary ?? "rgba(255,255,255,0.6)";
  const border = glassStyle?.border ?? "rgba(255,255,255,0.1)";

  const summary = [
    filterCount !== undefined ? `${filterCount} ${filterCount === 1 ? "filter" : "filters"}` : null,
    matchCount !== undefined ? `${matchCount} ${matchCount === 1 ? "link" : "links"}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.5)" }}
      onPointerDown={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hintId}
        data-testid="save-card-dialog"
        className="rounded-2xl p-6 w-full max-w-sm mx-4"
        style={{
          background: glassStyle?.bg ?? "rgba(11,14,20,0.95)",
          backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : "blur(20px)",
          WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : "blur(20px)",
          border: `1px solid ${border}`,
          boxShadow: glassStyle?.shadow,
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
          {isEditing ? "Update card" : "Save as new card"}
        </h3>
        {summary && (
          <p className="text-[12px] mb-3" style={{ color: textSecondary }}>
            {summary}
          </p>
        )}
        <label className="block text-[11px] font-medium mb-1.5" style={{ color: textSecondary }}>
          Card name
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
              background: glassStyle?.contentBg ?? "rgba(255,255,255,0.05)",
              color: text,
              border: `1px solid ${error ? "rgba(239,68,68,0.6)" : border}`,
            }}
          />
        </label>
        {error && (
          <p role="alert" className="text-[12px] mb-2" style={{ color: "#f87171" }}>
            {error}
          </p>
        )}
        <p id={hintId} className="text-[11px] mb-4" style={{ color: textSecondary, opacity: 0.8 }}>
          Enter to {isEditing ? "update" : "save"} · Esc to go back
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="sb-focus flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors"
            style={{ background: "rgba(255,255,255,0.05)", color: textSecondary, border: `1px solid ${border}` }}
          >
            Cancel
          </button>
          {isEditing && onSaveAsNew && (
            <button
              type="button"
              onClick={() => run(onSaveAsNew)}
              disabled={saving || !trimmed}
              className="sb-focus flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors disabled:opacity-50"
              style={{ background: "rgba(255,255,255,0.05)", color: text, border: `1px solid ${border}` }}
            >
              Save as new
            </button>
          )}
          <button
            type="submit"
            disabled={saving || !trimmed}
            className="sb-focus flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors"
            style={{
              background: trimmed ? "rgba(59,130,246,0.2)" : "rgba(255,255,255,0.05)",
              color: trimmed ? "#60a5fa" : textSecondary,
              border: `1px solid ${trimmed ? "rgba(59,130,246,0.3)" : border}`,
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
