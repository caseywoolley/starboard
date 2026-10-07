"use client";

import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon } from "@/components/icons";
import {
  hydrateLinks,
  hydrateCollections,
  hydrateFacets,
  hydrateLinkFacets,
  hydrateSettings,
  hydrateDomainFavicons,
  persistEssentialsToLocalStorage,
  settingsCollection,
} from "@/lib/starboard-db";
import {
  initPreloadCache,
  updatePreloadCache,
} from "@/lib/preload-cache";

type ImportStatus = "idle" | "uploading" | "success" | "error";

/** Counts read from the export in the browser, so the status can say what's being imported. */
type ExportSummary = { starmarks: number; tags: number; collections: number; bytes: number };

function summarizeExport(text: string, bytes: number): ExportSummary | null {
  try {
    const tables: Array<{ tableName: string; rows?: unknown[] }> = JSON.parse(text)?.data?.data ?? [];
    const rows = (name: string) => tables.find((t) => t.tableName === name)?.rows?.length ?? 0;
    return { starmarks: rows("starmarks"), tags: rows("tags"), collections: rows("collections"), bytes };
  } catch {
    return null;
  }
}

const formatBytes = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function hashString(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return h;
}

type ImportResult = {
  linksImported: number;
  linksSkipped: number;
  ratingFacetCreated: boolean;
  tagFacetsCreated: number;
  ratingFacetsCreated: number;
  tagsAttached?: number;
  collectionsImported: number;
  collectionsSkipped: number;
  errors: string[];
};

export default function ImportPage() {
  const router = useRouter();
  const [status, setStatus] = useState<ImportStatus>("idle");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [step, setStep] = useState("");
  const [summary, setSummary] = useState<ExportSummary | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [durationMs, setDurationMs] = useState<number | null>(null);

  useEffect(() => {
    if (status !== "uploading") return;
    const started = Date.now();
    setElapsed(0);
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [status]);

  const handleFile = useCallback(async (file: File) => {
    if (!file.name.endsWith(".json")) {
      setError("Please select a JSON file");
      return;
    }

    setStatus("uploading");
    setError(null);
    setResult(null);
    setDurationMs(null);
    setStep("Reading file…");

    try {
      const info = summarizeExport(await file.text(), file.size);
      setSummary(info);
      setStep(`Importing ${info ? `${info.starmarks.toLocaleString()} starmarks, ${info.tags} tags and ${info.collections} collections` : formatBytes(file.size)}…`);
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/import/starmarks", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const contentType = res.headers.get("content-type") ?? "";
        if (contentType.includes("application/json")) {
          const err = await res.json();
          throw new Error(err.error || "Import failed");
        }
        // Non-JSON error (e.g. an HTML 500 from the platform, not our handler).
        // Surface the status so the user sees a real message instead of a
        // "Unexpected token <" JSON.parse crash.
        throw new Error(
          `Import failed with HTTP ${res.status}. The server did not return a JSON error — please try again and check the server logs.`
        );
      }

      const data = await res.json();
      setDurationMs(typeof data.durationMs === "number" ? data.durationMs : null);

      // The import response is a summary; load the updated library separately.
      setStep("Loading your updated library…");
      try {
        const preloadRes = await fetch("/api/preload");
        if (preloadRes.ok) data.preload = await preloadRes.json();
      } catch (e) {
        console.warn("[import] preload refetch failed", e);
      }

      // Persist the freshly-imported data into the client cache (IndexedDB
      // preload cache + localStorage essentials) so a full page refresh keeps
      // the import. This is essential on Vercel, where the sqlite DB in /tmp
      // is ephemeral and /api/preload returns empty after a cold start.
      if (data.preload) {
        try {
          await initPreloadCache();
          const preload = data.preload;
          // The import snapshot's settings reflect the server DB (real on a
          // persistent dev DB, null on Vercel's ephemeral DB). Preserve the
          // client's current settings so they survive a refresh — this cache
          // overwrite must not drop the user's saved theme/background.
          preload.settings =
            [...settingsCollection.values()][0] ?? preload.settings ?? null;
          const hash = hashString(JSON.stringify(preload));
          hydrateLinks(preload.links ?? []);
          hydrateCollections(preload.collections ?? []);
          hydrateFacets(preload.facets ?? []);
          hydrateLinkFacets(preload.linkFacets ?? []);
          hydrateSettings(preload.settings ?? null);
          hydrateDomainFavicons(preload.domainFavicons ?? []);
          persistEssentialsToLocalStorage();
          updatePreloadCache(preload, hash).catch(() => {});
        } catch (e) {
          console.warn("[import] failed to persist client cache", e);
        }
      }
      setResult(data.result ?? data);
      setStatus("success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
      setStatus("error");
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragActive(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragActive(false);
  }, []);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: "var(--sb-bg-deep)" }}>
      <div className="w-full max-w-lg">
        {/* Back button */}
        <button
          onClick={() => router.push("/")}
          className="flex items-center gap-2 mb-6 text-sm transition-colors"
          style={{ color: "rgba(255,255,255,0.5)" }}
        >
          <ArrowLeftIcon className="w-4 h-4" />
          Back to Dashboard
        </button>

        {/* Title */}
        <h1 className="text-2xl font-semibold mb-1" style={{ color: "var(--sb-text-primary)" }}>
          Import from Starmarks
        </h1>
        <p className="text-sm mb-8" style={{ color: "var(--sb-text-secondary)" }}>
          Upload your Starmarks export JSON file to import links, tags, ratings, and collections.
        </p>

        {/* Drop zone */}
        {status === "idle" && (
          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className="relative rounded-2xl border-2 border-dashed p-12 text-center transition-colors"
            style={{
              borderColor: dragActive ? "rgba(99,102,241,0.5)" : "rgba(255,255,255,0.1)",
              background: dragActive ? "rgba(99,102,241,0.05)" : "rgba(255,255,255,0.02)",
            }}
          >
            <input
              type="file"
              accept=".json"
              onChange={handleInputChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <div className="text-4xl mb-3">📦</div>
            <p className="text-sm font-medium mb-1" style={{ color: "var(--sb-text-primary)" }}>
              Drop your Starmarks export here
            </p>
            <p className="text-xs" style={{ color: "var(--sb-text-muted)" }}>
              or click to browse
            </p>
          </div>
        )}

        {/* Uploading */}
        {status === "uploading" && (
          <div className="rounded-2xl p-12 text-center" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <div className="w-8 h-8 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-sm font-medium" role="status" aria-live="polite" style={{ color: "var(--sb-text-primary)" }}>
              {step || "Importing…"}
            </p>
            <p className="text-xs mt-1" style={{ color: "var(--sb-text-muted)" }}>
              {summary ? `${formatBytes(summary.bytes)} export · ` : ""}{elapsed}s elapsed · large exports usually finish in under 30 seconds
            </p>
          </div>
        )}

        {/* Success */}
        {status === "success" && result && (
          <div className="rounded-2xl p-6" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <h2 className="text-lg font-medium mb-4" style={{ color: "var(--sb-text-primary)" }}>
              Import Complete
            </h2>
            {durationMs !== null && (
              <p className="text-xs -mt-3 mb-4" style={{ color: "var(--sb-text-muted)" }}>Finished in {(durationMs / 1000).toFixed(1)}s</p>
            )}

            <div className="space-y-3">
              <div className="flex justify-between items-center py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <span className="text-sm" style={{ color: "var(--sb-text-secondary)" }}>Links imported</span>
                <span className="text-sm font-mono" style={{ color: "var(--sb-text-primary)" }}>{result.linksImported}</span>
              </div>
              {result.linksSkipped > 0 && (
                <div className="flex justify-between items-center py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  <span className="text-sm" style={{ color: "var(--sb-text-secondary)" }}>Links skipped (duplicates / extensions)</span>
                  <span className="text-sm font-mono" style={{ color: "var(--sb-text-muted)" }}>{result.linksSkipped}</span>
                </div>
              )}
              <div className="flex justify-between items-center py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <span className="text-sm" style={{ color: "var(--sb-text-secondary)" }}>Ratings attached</span>
                <span className="text-sm font-mono" style={{ color: "var(--sb-text-primary)" }}>{result.ratingFacetsCreated}</span>
              </div>
              {result.tagsAttached !== undefined && (
                <div className="flex justify-between items-center py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  <span className="text-sm" style={{ color: "var(--sb-text-secondary)" }}>Tags attached</span>
                  <span className="text-sm font-mono" style={{ color: "var(--sb-text-primary)" }}>{result.tagsAttached}</span>
                </div>
              )}
              <div className="flex justify-between items-center py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <span className="text-sm" style={{ color: "var(--sb-text-secondary)" }}>New tags</span>
                <span className="text-sm font-mono" style={{ color: "var(--sb-text-primary)" }}>{result.tagFacetsCreated}</span>
              </div>
              {result.collectionsImported > 0 && (
                <div className="flex justify-between items-center py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  <span className="text-sm" style={{ color: "var(--sb-text-secondary)" }}>Collections imported</span>
                  <span className="text-sm font-mono" style={{ color: "var(--sb-text-primary)" }}>{result.collectionsImported}</span>
                </div>
              )}
              {result.collectionsSkipped > 0 && (
                <div className="flex justify-between items-center py-2">
                  <span className="text-sm" style={{ color: "var(--sb-text-secondary)" }}>Collections skipped</span>
                  <span className="text-sm font-mono" style={{ color: "var(--sb-text-muted)" }}>{result.collectionsSkipped}</span>
                </div>
              )}
            </div>

            {result.errors.length > 0 && (
              <div className="mt-4 p-3 rounded-xl" style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)" }}>
                <p className="text-xs font-medium mb-1" style={{ color: "#EF4444" }}>Errors ({result.errors.length})</p>
                <ul className="text-xs space-y-0.5" style={{ color: "rgba(239,68,68,0.8)" }}>
                  {result.errors.slice(0, 5).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                  {result.errors.length > 5 && <li>...and {result.errors.length - 5} more</li>}
                </ul>
              </div>
            )}

            <button
              onClick={() => router.push("/")}
              className="mt-6 w-full py-2.5 rounded-xl text-sm font-medium transition-colors"
              style={{ background: "var(--sb-accent-blue)", color: "white" }}
            >
              Go to Dashboard
            </button>
          </div>
        )}

        {/* Error */}
        {status === "error" && error && (
          <div className="rounded-2xl p-6 text-center" style={{ background: "rgba(239,68,68,0.05)", border: "1px solid rgba(239,68,68,0.2)" }}>
            <div className="text-3xl mb-3">⚠️</div>
            <h2 className="text-lg font-medium mb-2" style={{ color: "#EF4444" }}>Import Failed</h2>
            <p className="text-sm mb-4" style={{ color: "rgba(239,68,68,0.8)" }}>{error}</p>
            <button
              onClick={() => {
                setStatus("idle");
                setError(null);
              }}
              className="px-4 py-2 rounded-xl text-sm font-medium transition-colors"
              style={{ background: "rgba(239,68,68,0.15)", color: "#EF4444", border: "1px solid rgba(239,68,68,0.3)" }}
            >
              Try Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
