"use client";

import { useState, useRef, useCallback } from "react";
import { useStarboard } from "@/lib/starboard-context";

type FaviconManagerContentProps = {
  domain: string;
  onClose: () => void;
};

export function FaviconManagerContent({ domain, onClose }: FaviconManagerContentProps) {
  const { getDomainFavicon, refetchFavicon, uploadCustomFavicon, toggleFaviconSource, removeCustomFavicon } = useStarboard();
  const record = getDomainFavicon(domain);
  const source = record?.faviconSource ?? "default";
  const [uploading, setUploading] = useState(false);
  const [refetching, setRefetching] = useState(false);
  const [toggling, setToggling] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await uploadCustomFavicon(domain, file);
    } catch (err) {
      console.error("Upload failed", err);
    }
    setUploading(false);
    onClose();
  }, [domain, uploadCustomFavicon, onClose]);

  const handleToggle = useCallback(async () => {
    setToggling(true);
    try {
      await toggleFaviconSource(domain);
    } catch (err) {
      console.error("Toggle failed", err);
    }
    setToggling(false);
    onClose();
  }, [domain, toggleFaviconSource, onClose]);

  const handleRefetch = useCallback(async () => {
    setRefetching(true);
    try {
      await refetchFavicon(domain);
    } catch (err) {
      console.error("Refetch failed", err);
    }
    setRefetching(false);
    onClose();
  }, [domain, refetchFavicon, onClose]);

  const handleRemoveCustom = useCallback(async () => {
    try {
      await removeCustomFavicon(domain);
    } catch (err) {
      console.error("Remove custom failed", err);
    }
    onClose();
  }, [domain, removeCustomFavicon, onClose]);

  return (
    <div
      className="rounded-xl overflow-hidden shadow-xl"
      style={{
        background: "rgba(16, 20, 30, 0.95)",
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        border: "1px solid rgba(255,255,255,0.1)",
        minWidth: "200px",
      }}
    >
      <div className="px-3 py-2 border-b border-white/10">
        <span className="text-[11px] font-medium text-white/70 truncate block">{domain}</span>
      </div>

      <div className="p-1.5 space-y-0.5">
        <div className="flex items-center gap-2 px-2 py-1.5">
          <img
            src={`/api/favicon/${domain}`}
            alt=""
            width={24}
            height={24}
            className="rounded-sm shrink-0"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
          <span className="text-[11px] text-white/50">
            {source === "custom" ? "Custom favicon" : "Default favicon"}
          </span>
        </div>

        <button
          onClick={handleToggle}
          disabled={toggling}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] text-white/70 hover:bg-white/5 transition-colors disabled:opacity-50"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12a9 9 0 0 1-9 9m9-9a9 9 0 0 0-9-9m9 9H3m9 9a9 9 0 0 1-9-9m9 9c1.66 0 3-4.03 3-9s-1.34-9-3-9m0 18c-1.66 0-3-4.03-3-9s1.34-9 3-9m-9 9a9 9 0 0 1 9-9" />
          </svg>
          {source === "custom" ? "Use default" : "Use custom"}
        </button>

        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] text-white/70 hover:bg-white/5 transition-colors disabled:opacity-50"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17,8 12,3 7,8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          {uploading ? "Uploading..." : "Upload custom"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={handleUpload}
        />

        {source !== "custom" && (
          <button
            onClick={handleRefetch}
            disabled={refetching}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] text-white/70 hover:bg-white/5 transition-colors disabled:opacity-50"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23,4 23,10 17,10" />
              <polyline points="1,20 1,14 7,14" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            {refetching ? "Refetching..." : "Refetch from source"}
          </button>
        )}

        {source === "custom" && (
          <button
            onClick={handleRemoveCustom}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] text-red-400/70 hover:bg-red-500/10 transition-colors"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3,6 5,6 21,6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
            Remove custom
          </button>
        )}
      </div>
    </div>
  );
}
