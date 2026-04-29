"use client";

import { useState, useEffect, useCallback } from "react";
import type { Link } from "@/types";
import { XIcon, ExternalLinkIcon, EyeIcon, TrashIcon } from "./icons";
import { FacetRating, FacetBadge } from "./facet-rating";

type FacetAttachment = {
  id: string;
  facetDefinitionId: string;
  numericValue: number | null;
  textContent: string | null;
  valueInterfaceId: string | null;
};

type FacetDef = {
  id: string;
  name: string;
  type: string;
  color: string | null;
  icon: string | null;
  defaultValueInterfaceId: string | null;
};

type ValueInterfaceWithOptions = {
  id: string;
  name: string;
  options: {
    id: string;
    label: string;
    icon: string;
    value: number;
    sortOrder: number;
  }[];
};

type Props = {
  link: Link;
  onClose: () => void;
  onDeleted: () => void;
};

export function LinkDetail({ link, onClose, onDeleted }: Props) {
  const [attachments, setAttachments] = useState<FacetAttachment[]>([]);
  const [facetDefs, setFacetDefs] = useState<FacetDef[]>([]);
  const [viMap, setViMap] = useState<Record<string, ValueInterfaceWithOptions>>({});
  const [showAddFacet, setShowAddFacet] = useState(false);

  const loadData = useCallback(async () => {
    const [facetsRes, defsRes, viRes] = await Promise.all([
      fetch(`/api/links/${link.id}/facets`),
      fetch("/api/facets"),
      fetch("/api/value-interfaces"),
    ]);
    const facetsData = await facetsRes.json();
    const defsData = await defsRes.json();
    const viData = await viRes.json();

    setAttachments(facetsData.facets ?? []);
    setFacetDefs(defsData.facets ?? []);

    const map: Record<string, ValueInterfaceWithOptions> = {};
    for (const vi of viData.valueInterfaces ?? []) {
      map[vi.id] = vi;
    }
    setViMap(map);
  }, [link.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  async function handleDelete() {
    await fetch(`/api/links/${link.id}`, { method: "DELETE" });
    onDeleted();
  }

  async function handleVisit() {
    await fetch(`/api/links/${link.id}/visit`, { method: "POST" });
    window.open(link.url, "_blank");
  }

  async function handleAttachFacet(facetDefId: string) {
    const def = facetDefs.find((d) => d.id === facetDefId);
    await fetch(`/api/links/${link.id}/facets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        facetDefinitionId: facetDefId,
        valueInterfaceId: def?.defaultValueInterfaceId ?? null,
      }),
    });
    setShowAddFacet(false);
    loadData();
  }

  async function handleRatingChange(attachmentId: string, facetDefId: string, numericValue: number) {
    const attachment = attachments.find((a) => a.id === attachmentId);
    if (!attachment) return;

    await fetch(`/api/links/${link.id}/facets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        facetDefinitionId: facetDefId,
        valueInterfaceId: attachment.valueInterfaceId,
        numericValue,
      }),
    });
    loadData();
  }

  const domain = (() => {
    try { return new URL(link.url).hostname.replace("www.", ""); }
    catch { return link.url; }
  })();

  const attachedIds = new Set(attachments.map((a) => a.facetDefinitionId));
  const unattachedFacets = facetDefs.filter((d) => !attachedIds.has(d.id));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end animate-fade-in"
      style={{ background: "rgba(0, 0, 0, 0.5)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-[520px] h-full overflow-y-auto border-l"
        style={{
          background: "var(--sb-bg-surface)",
          borderColor: "var(--sb-border)",
          animation: "slide-in-right 0.25s ease-out",
        }}
      >
        <style>{`
          @keyframes slide-in-right {
            from { transform: translateX(100%); }
            to { transform: translateX(0); }
          }
        `}</style>

        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 h-14 border-b"
          style={{ background: "var(--sb-bg-surface)", borderColor: "var(--sb-border-subtle)" }}
        >
          <span className="text-[11px] font-medium" style={{ color: "var(--sb-text-tertiary)" }}>
            Link Details
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={handleDelete}
              className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors"
              style={{ color: "var(--sb-text-tertiary)" }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "var(--sb-rose-muted)";
                e.currentTarget.style.color = "var(--sb-rose)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "transparent";
                e.currentTarget.style.color = "var(--sb-text-tertiary)";
              }}
              title="Delete link"
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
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
        </div>

        <div className="p-6 space-y-6">
          {/* Title + URL */}
          <div>
            <h2
              className="text-[22px] font-semibold leading-tight mb-2"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {link.title}
            </h2>
            <button
              onClick={handleVisit}
              className="flex items-center gap-1.5 text-[13px] font-medium transition-colors group"
              style={{ color: "var(--sb-accent)" }}
            >
              <span className="truncate max-w-[350px]">{domain}</span>
              <ExternalLinkIcon className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 transition-opacity" />
            </button>
          </div>

          {/* Description */}
          {link.description && (
            <p className="text-[13px] leading-relaxed" style={{ color: "var(--sb-text-secondary)" }}>
              {link.description}
            </p>
          )}

          {/* Meta row */}
          <div className="flex items-center gap-4 flex-wrap">
            <span className="flex items-center gap-1.5 text-[12px]" style={{ color: "var(--sb-text-tertiary)" }}>
              <EyeIcon className="w-3.5 h-3.5" />
              {link.visitCount} visits
            </span>
            <span className="text-[12px]" style={{ color: "var(--sb-text-tertiary)" }}>
              Captured {link.capturedAt ? new Date(link.capturedAt).toLocaleDateString() : "—"}
            </span>
            <span className="text-[12px]" style={{ color: "var(--sb-text-tertiary)" }}>
              Source: {link.source}
            </span>
          </div>

          {/* Divider */}
          <div className="border-t" style={{ borderColor: "var(--sb-border-subtle)" }} />

          {/* Facets section */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[13px] font-semibold" style={{ color: "var(--sb-text-secondary)" }}>
                Facets
              </h3>
              <button
                onClick={() => setShowAddFacet(!showAddFacet)}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-md transition-colors"
                style={{
                  background: showAddFacet ? "var(--sb-bg-active)" : "var(--sb-bg-hover)",
                  color: "var(--sb-text-secondary)",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "var(--sb-bg-active)"; }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = showAddFacet ? "var(--sb-bg-active)" : "var(--sb-bg-hover)";
                }}
              >
                + Add Facet
              </button>
            </div>

            {/* Add facet dropdown */}
            {showAddFacet && (
              <div
                className="mb-4 p-3 rounded-xl border animate-scale-in"
                style={{ background: "var(--sb-bg-raised)", borderColor: "var(--sb-border)" }}
              >
                {unattachedFacets.length === 0 ? (
                  <p className="text-[12px]" style={{ color: "var(--sb-text-tertiary)" }}>
                    No facets available. Create one first.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {unattachedFacets.map((def) => (
                      <button
                        key={def.id}
                        onClick={() => handleAttachFacet(def.id)}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-[13px] text-left transition-colors"
                        style={{ color: "var(--sb-text-primary)" }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = "var(--sb-bg-hover)"; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                      >
                        {def.icon && <span>{def.icon}</span>}
                        <span className="font-medium">{def.name}</span>
                        <span className="text-[11px] ml-auto" style={{ color: "var(--sb-text-tertiary)" }}>
                          {def.type}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Attached facets */}
            {attachments.length === 0 && !showAddFacet ? (
              <p className="text-[12px]" style={{ color: "var(--sb-text-tertiary)" }}>
                No facets attached yet.
              </p>
            ) : (
              <div className="space-y-3">
                {attachments.map((att) => {
                  const def = facetDefs.find((d) => d.id === att.facetDefinitionId);
                  if (!def) return null;
                  const vi = att.valueInterfaceId ? viMap[att.valueInterfaceId] : null;

                  return (
                    <div
                      key={att.id}
                      className="p-3 rounded-xl border"
                      style={{ background: "var(--sb-bg-raised)", borderColor: "var(--sb-border)" }}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <FacetBadge
                          name={def.name}
                          color={def.color}
                          numericValue={att.numericValue}
                          type={def.type}
                        />
                      </div>
                      {vi && vi.options.length > 0 && (def.type === "rating" || def.type === "rating_text") && (
                        <div className="mt-2">
                          <FacetRating
                            options={vi.options}
                            value={att.numericValue}
                            onChange={(val) => handleRatingChange(att.id, def.id, val)}
                          />
                        </div>
                      )}
                      {att.textContent && (
                        <p className="mt-2 text-[12px] leading-relaxed"
                          style={{ color: "var(--sb-text-secondary)" }}
                        >
                          {att.textContent}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
