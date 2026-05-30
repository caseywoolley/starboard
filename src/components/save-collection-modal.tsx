"use client";

import { useState, useRef, useEffect } from "react";

type SaveCollectionModalProps = {
  open: boolean;
  initialName?: string;
  isEditing: boolean;
  onSave: (name: string) => Promise<void>;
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
  onSave,
  onClose,
  glassStyle,
}: SaveCollectionModalProps) {
  const [name, setName] = useState(initialName ?? "");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName(initialName ?? "");
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, initialName]);

  if (!open) return null;

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave(name.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.5)" }}
      onPointerDown={onClose}
    >
      <div
        className="rounded-2xl p-6 w-full max-w-sm mx-4"
        style={{
          background: glassStyle?.bg ?? "rgba(11,14,20,0.95)",
          backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : "blur(20px)",
          WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : "blur(20px)",
          border: `1px solid ${glassStyle?.border ?? "rgba(255,255,255,0.1)"}`,
          boxShadow: glassStyle?.shadow,
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <h3
          className="text-[15px] font-semibold mb-3"
          style={{ color: glassStyle?.text ?? "#e2e8f0" }}
        >
          {isEditing ? "Edit Collection" : "Save as Collection"}
        </h3>
        <input
          ref={inputRef}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSave();
            if (e.key === "Escape") onClose();
          }}
          placeholder="Collection name..."
          className="w-full rounded-lg px-3 py-2 text-[13px] outline-none mb-4"
          style={{
            background: glassStyle?.contentBg ?? "rgba(255,255,255,0.05)",
            color: glassStyle?.text ?? "#e2e8f0",
            border: `1px solid ${glassStyle?.border ?? "rgba(255,255,255,0.1)"}`,
          }}
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors"
            style={{
              background: "rgba(255,255,255,0.05)",
              color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.6)",
              border: `1px solid ${glassStyle?.border ?? "rgba(255,255,255,0.08)"}`,
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !name.trim()}
            className="flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors"
            style={{
              background: name.trim() ? "rgba(59,130,246,0.2)" : "rgba(255,255,255,0.05)",
              color: name.trim() ? "#60a5fa" : (glassStyle?.textSecondary ?? "rgba(255,255,255,0.4)"),
              border: `1px solid ${name.trim() ? "rgba(59,130,246,0.3)" : (glassStyle?.border ?? "rgba(255,255,255,0.08)")}`,
              opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? "Saving..." : isEditing ? "Update" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
