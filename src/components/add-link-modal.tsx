"use client";

import { useState, useEffect, useRef } from "react";
import { XIcon } from "./icons";

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
};

export function AddLinkModal({ open, onClose, onCreated }: Props) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [source, setSource] = useState("manual");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setUrl("");
      setTitle("");
      setDescription("");
      setSource("manual");
      setError("");
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url || !title) {
      setError("URL and title are required");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, title, description: description || null, source }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to create link");
        return;
      }
      onCreated();
      onClose();
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }

  if (!open) return null;

  const inputClass =
    "w-full rounded-lg px-3 py-2.5 text-[13px] outline-none transition-all duration-150 border placeholder:opacity-40";
  const inputStyle = {
    background: "var(--sb-bg-deep)",
    borderColor: "var(--sb-border)",
    color: "var(--sb-text-primary)",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] animate-fade-in"
      style={{ background: "rgba(0, 0, 0, 0.6)", backdropFilter: "blur(8px)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-[480px] rounded-2xl border p-6 animate-scale-in"
        style={{
          background: "var(--sb-bg-surface)",
          borderColor: "var(--sb-border)",
          boxShadow: "0 25px 60px rgba(0, 0, 0, 0.5)",
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-[18px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>
            New Link
          </h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors"
            style={{ color: "var(--sb-text-tertiary)" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "var(--sb-bg-hover)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--sb-text-tertiary)" }}
            >
              URL
            </label>
            <input
              ref={inputRef}
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className={inputClass}
              style={inputStyle}
              onFocus={(e) => { e.currentTarget.style.borderColor = "var(--sb-border-focus)"; }}
              onBlur={(e) => { e.currentTarget.style.borderColor = "var(--sb-border)"; }}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--sb-text-tertiary)" }}
            >
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Give it a name"
              className={inputClass}
              style={inputStyle}
              onFocus={(e) => { e.currentTarget.style.borderColor = "var(--sb-border-focus)"; }}
              onBlur={(e) => { e.currentTarget.style.borderColor = "var(--sb-border)"; }}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--sb-text-tertiary)" }}
            >
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes..."
              rows={2}
              className={`${inputClass} resize-none`}
              style={inputStyle}
              onFocus={(e) => { e.currentTarget.style.borderColor = "var(--sb-border-focus)"; }}
              onBlur={(e) => { e.currentTarget.style.borderColor = "var(--sb-border)"; }}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--sb-text-tertiary)" }}
            >
              Source
            </label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="w-full rounded-lg px-3 py-2.5 text-[13px] outline-none border appearance-none cursor-pointer"
              style={inputStyle}
            >
              <option value="manual">Manual</option>
              <option value="extension">Extension</option>
              <option value="api">API</option>
              <option value="import_twitter">Twitter Import</option>
              <option value="import_reddit">Reddit Import</option>
            </select>
          </div>

          {error && (
            <p className="text-[12px] font-medium px-1" style={{ color: "var(--sb-rose)" }}>
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg px-4 py-2.5 text-[13px] font-medium border transition-colors"
              style={{
                borderColor: "var(--sb-border)",
                color: "var(--sb-text-secondary)",
                background: "transparent",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--sb-bg-hover)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-lg px-4 py-2.5 text-[13px] font-semibold transition-all duration-150"
              style={{
                background: loading ? "var(--sb-accent-muted)" : "var(--sb-accent)",
                color: "#fff",
                opacity: loading ? 0.7 : 1,
              }}
              onMouseEnter={(e) => { if (!loading) e.currentTarget.style.background = "var(--sb-accent-muted)"; }}
              onMouseLeave={(e) => { if (!loading) e.currentTarget.style.background = "var(--sb-accent)"; }}
            >
              {loading ? "Saving..." : "Save Link"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
