"use client";

import { useState, useEffect, useRef } from "react";
import { FaviconImage } from "@/components/favicon";
import { StarRating } from "@/components/star-rating";
import { XIcon } from "@/components/icons";
import type { GlassTheme } from "@/lib/glass-theme";

type LinkEditPanelProps = {
  open: boolean;
  linkId: string | null;
  glass: GlassTheme;
  linkTitle: string;
  linkDescription: string;
  linkUrl: string;
  linkOriginalTitle: string | null;
  linkFaviconUrl: string | null;
  linkRating: number;
  linkTags: string[];
  allTags: string[];
  onClose: () => void;
  onUpdateLink: (id: string, data: { title?: string; description?: string; originalTitle?: string }) => Promise<any>;
  onUpdateRating: (linkId: string, rating: number) => Promise<void>;
  onAddTag: (linkId: string, tagName: string) => Promise<any>;
  onRemoveTag: (linkId: string, tagName: string) => Promise<void>;
};

export function LinkEditPanel({
  open,
  linkId,
  glass,
  linkTitle: titleProp,
  linkDescription: descProp,
  linkUrl: urlProp,
  linkOriginalTitle: originalTitleProp,
  linkFaviconUrl: faviconUrlProp,
  linkRating: ratingProp,
  linkTags: tagsProp,
  allTags,
  onClose,
  onUpdateLink,
  onUpdateRating,
  onAddTag,
  onRemoveTag,
}: LinkEditPanelProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState("");
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);
  const [copied, setCopied] = useState(false);
  const tagInputRef = useRef<HTMLInputElement>(null);

  const existingTagNames = allTags.filter((n) => !tags.includes(n));

  const initialTitleRef = useRef(titleProp);
  const initialDescRef = useRef(descProp);
  useEffect(() => {
    initialTitleRef.current = titleProp;
    initialDescRef.current = descProp;
  }, [titleProp, descProp]);

  useEffect(() => {
    if (!open) return;
    setTitle(titleProp ?? "");
    setDescription(descProp ?? "");
    setRating(ratingProp ?? 0);
    setTags(tagsProp ?? []);
    setNewTag("");
    setShowTagSuggestions(false);
    setCopied(false);
  }, [open, titleProp, descProp, ratingProp, tagsProp]);

  const handleTitleBlur = async () => {
    if (!linkId) return;
    if (title !== initialTitleRef.current) {
      await onUpdateLink(linkId, { title });
    }
  };

  const handleDescriptionBlur = async () => {
    if (!linkId) return;
    if (description !== initialDescRef.current) {
      await onUpdateLink(linkId, { description });
    }
  };

  const handleRevertTitle = async () => {
    if (!linkId || !originalTitleProp) return;
    setTitle(originalTitleProp);
    await onUpdateLink(linkId, { title: originalTitleProp });
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(urlProp).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const handleAddTag = async () => {
    if (!linkId || !newTag.trim()) return;
    const tagName = newTag.trim();
    try {
      await onAddTag(linkId, tagName);
      setTags((prev) => [...prev, tagName]);
      setNewTag("");
      setShowTagSuggestions(false);
    } catch {}
  };

  const handleRemoveTag = async (tagName: string) => {
    if (!linkId) return;
    try {
      await onRemoveTag(linkId, tagName);
      setTags((prev) => prev.filter((t) => t !== tagName));
    } catch {}
  };

  const handleRatingChange = async (newRating: number) => {
    if (!linkId) return;
    setRating(newRating);
    await onUpdateRating(linkId, newRating);
  };

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-30" onClick={onClose} />
      )}
      <div
        className="fixed top-0 right-0 h-full z-40 w-80 flex flex-col transition-transform duration-300 ease-out"
        style={{
          transform: open ? "translateX(0)" : "translateX(100%)",
          background: glass.panelBg,
          borderLeft: `1px solid ${glass.panelBorder}`,
          boxShadow: `-8px 0 32px rgba(0,0,0,${glass.shadowValue * 0.5})`,
        }}
      >
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${glass.dividerColor}` }}>
          <div className="flex items-center gap-3 min-w-0">
            <FaviconImage url={urlProp} size={24} className="rounded-sm shrink-0" />
            <h2 className="text-[14px] font-semibold truncate" style={{ color: glass.panelText }}>Edit Link</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg transition-colors shrink-0" style={{ color: glass.panelTextMuted }} onMouseEnter={(e) => e.currentTarget.style.color = glass.panelText} onMouseLeave={(e) => e.currentTarget.style.color = glass.panelTextMuted}>
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 custom-scrollbar">
          {/* URL */}
          <button
            onClick={handleCopyUrl}
            className="w-full text-left px-3 py-2 rounded-lg transition-colors"
            style={{ background: glass.panelInputBg, border: `1px solid ${glass.panelInputBorder}` }}
          >
            <p className="text-[10px] truncate" style={{ color: glass.panelTextMuted }}>{urlProp}</p>
            <span className="text-[9px]" style={{ color: copied ? "#22c55e" : glass.panelTextSecondary }}>
              {copied ? "Copied!" : "Click to copy"}
            </span>
          </button>

          {/* Title */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold mb-2" style={{ color: glass.panelTextSecondary }}>Title</h3>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleTitleBlur}
              className="w-full px-3 py-2 rounded-lg text-[12px] outline-none transition-colors"
              style={{ background: glass.panelInputBg, border: `1px solid ${glass.panelInputBorder}`, color: glass.panelText }}
              placeholder="Link title"
            />
            {originalTitleProp && title !== originalTitleProp && (
              <button
                onClick={handleRevertTitle}
                className="mt-1.5 text-[10px] font-medium transition-colors"
                style={{ color: glass.panelTextSecondary }}
                onMouseEnter={(e) => e.currentTarget.style.color = glass.panelText}
                onMouseLeave={(e) => e.currentTarget.style.color = glass.panelTextSecondary}
              >
                Revert to original
              </button>
            )}
          </div>

          {/* Description */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold mb-2" style={{ color: glass.panelTextSecondary }}>Description</h3>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={handleDescriptionBlur}
              rows={3}
              className="w-full px-3 py-2 rounded-lg text-[12px] outline-none resize-none transition-colors"
              style={{ background: glass.panelInputBg, border: `1px solid ${glass.panelInputBorder}`, color: glass.panelText }}
              placeholder="Add a description"
            />
          </div>

          {/* Rating */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold mb-2" style={{ color: glass.panelTextSecondary }}>Rating</h3>
            <StarRating
              value={rating}
              onChange={handleRatingChange}
              size={24}
              gap={2}
            />
          </div>

          {/* Tags */}
          <div>
            <h3 className="text-[11px] uppercase tracking-wider font-semibold mb-2" style={{ color: glass.panelTextSecondary }}>Tags</h3>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium"
                  style={{ background: `${glass.panelInputBg}`, border: `1px solid ${glass.panelInputBorder}`, color: glass.panelText }}
                >
                  {tag}
                  <button
                    onClick={() => handleRemoveTag(tag)}
                    className="hover:opacity-70 transition-opacity"
                    style={{ color: glass.panelTextMuted }}
                  >
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M4 4l8 8M12 4l-8 8" />
                    </svg>
                  </button>
                </span>
              ))}
            </div>
            <div className="relative">
              <input
                ref={tagInputRef}
                type="text"
                value={newTag}
                onChange={(e) => { setNewTag(e.target.value); setShowTagSuggestions(true); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddTag(); } }}
                onFocus={() => setShowTagSuggestions(true)}
                className="w-full px-3 py-2 rounded-lg text-[12px] outline-none transition-colors"
                style={{ background: glass.panelInputBg, border: `1px solid ${glass.panelInputBorder}`, color: glass.panelText }}
                placeholder="Add tag..."
              />
              {showTagSuggestions && newTag.trim() && (
                <div
                  className="absolute left-0 right-0 top-full mt-1 rounded-lg overflow-hidden z-10"
                  style={{ background: glass.panelBg, border: `1px solid ${glass.panelBorder}`, boxShadow: `0 4px 12px rgba(0,0,0,${glass.shadowValue * 0.3})` }}
                >
                  {existingTagNames
                    .filter((n) => n.toLowerCase().includes(newTag.toLowerCase()))
                    .slice(0, 5)
                    .map((name) => (
                      <button
                        key={name}
                        onClick={() => { setNewTag(name); tagInputRef.current?.focus(); }}
                        className="w-full text-left px-3 py-1.5 text-[11px] transition-colors"
                        style={{ color: glass.panelText }}
                        onMouseEnter={(e) => e.currentTarget.style.background = glass.hoverBg}
                        onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                      >
                        {name}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
