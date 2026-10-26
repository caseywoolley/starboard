"use client";

import { useState } from "react";
import { LinkItem } from "@/components/link-item";
import { StarRatingDefs } from "@/components/star-rating";
import { useGlassTheme } from "@/lib/glass-theme";
import { resolveLinkLayout, type LinkField, type LinkLayout, type LinkSize, type LinkView } from "@/lib/link-layout";
import type { EnrichedLink } from "@/lib/starboard-db";

const SAMPLE: EnrichedLink[] = [
  {
    id: "s1", url: "https://react.dev/learn/thinking-in-react", title: "Thinking in React", originalTitle: null,
    description: "A walkthrough of building a searchable product table, from mockup to components and state.",
    faviconUrl: null, capturedAt: "2026-09-12T10:00:00Z", lastVisitedAt: "2026-10-03T10:00:00Z", lastModifiedAt: null,
    visitCount: 14, source: "manual", rating: 5, tags: ["react", "guide"],
  } as unknown as EnrichedLink,
  {
    id: "s2", url: "https://github.com/vercel/next.js", title: "vercel/next.js: The React Framework", originalTitle: null,
    description: "Used by some of the world's largest companies, Next.js enables you to create full-stack web applications by extending the latest React features and integrating powerful Rust-based JavaScript tooling for the fastest builds.",
    faviconUrl: null, capturedAt: "2025-03-02T10:00:00Z", lastVisitedAt: null, lastModifiedAt: null,
    visitCount: 0, source: "import_starmarks", rating: 3, tags: ["nextjs", "framework", "oss", "tools"],
  } as unknown as EnrichedLink,
];

const COMBOS: Array<[string, LinkField[]]> = [
  ["favicon", ["favicon"]],
  ["favicon + name", ["favicon", "title"]],
  ["favicon + visited + rating", ["favicon", "visited", "rating"]],
  ["name + added", ["title", "added"]],
  ["name + url", ["title", "url"]],
  ["favicon + name + description", ["favicon", "title", "description"]],
  ["rating only", ["rating"]],
  ["tags only", ["tags"]],
  ["favicon + tags", ["favicon", "tags"]],
  ["url + visits + source", ["url", "visits", "source"]],
  ["name + tags + rating", ["title", "tags", "rating"]],
  ["everything", ["favicon", "title", "url", "description", "tags", "rating", "added", "visited", "visits", "source"]],
];
const VIEWS: LinkView[] = ["row", "card", "masonry"];
const SIZES: LinkSize[] = ["sm", "md", "lg"];
const noop = () => {};

const ROW_WIDTH = 300;
const GAP = 6;

/** Rows get a fixed list width; tiles get exactly two columns at their minimum width. */
function cellLayout(fields: LinkField[], view: LinkView, size: LinkSize): LinkLayout {
  const base = resolveLinkLayout(fields, view, size);
  const width = base.flow === "rows" ? ROW_WIDTH : base.minWidth * 2 + GAP;
  return resolveLinkLayout(fields, view, size, { width, gap: GAP });
}

function Cell({ layout, glass }: { layout: LinkLayout; glass: ReturnType<typeof useGlassTheme> }) {
  const item = (l: EnrichedLink) => <LinkItem key={l.id} link={l} layout={layout} glass={glass} onRatingChange={noop} preEnriched />;
  if (layout.flow === "rows") return <div style={{ width: 300 }}>{SAMPLE.map(item)}</div>;
  if (layout.flow === "columns") {
    return (
      <div style={{ display: "flex", gap: 6, alignItems: "flex-start", width: layout.minWidth * 2 + 6 }}>
        {SAMPLE.map((l) => <div key={l.id} style={{ flex: 1, minWidth: 0 }}>{item(l)}</div>)}
      </div>
    );
  }
  return <div style={{ display: "grid", gridTemplateColumns: `repeat(2, ${layout.minWidth}px)`, gap: 6 }}>{SAMPLE.map(item)}</div>;
}

export function ContactSheet() {
  const [view, setView] = useState<LinkView | "all">("all");
  const glass = useGlassTheme({ isLight: false, opacity: 0.75, blur: 20, shadow: 0.3 });
  const views = view === "all" ? VIEWS : [view];
  return (
    <div style={{ background: "linear-gradient(160deg,#0f172a,#1e1b4b 60%,#0b0e14)", minHeight: "100vh", padding: 24, color: "#e2e8f0" }}>
      <StarRatingDefs />
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", marginBottom: 16 }}>
        <h1 style={{ fontSize: 18, fontWeight: 600 }}>Link layout contact sheet</h1>
        {(["all", ...VIEWS] as const).map((v) => (
          <button key={v} data-view={v} onClick={() => setView(v)} style={{ fontSize: 12, padding: "2px 8px", borderRadius: 6, background: view === v ? "rgba(255,255,255,0.15)" : "transparent" }}>{v}</button>
        ))}
      </div>
      <table style={{ borderCollapse: "separate", borderSpacing: 12 }}>
        <thead>
          <tr>
            <th />
            {views.flatMap((v) => SIZES.map((s) => (
              <th key={`${v}${s}`} style={{ fontSize: 11, textAlign: "left", opacity: 0.7, fontWeight: 600 }}>{v} · {s.toUpperCase()}</th>
            )))}
          </tr>
        </thead>
        <tbody>
          {COMBOS.map(([name, fields]) => (
            <tr key={name}>
              <td style={{ fontSize: 11, opacity: 0.7, verticalAlign: "top", whiteSpace: "nowrap", paddingTop: 6 }}>{name}</td>
              {views.flatMap((v) => SIZES.map((s) => (
                <td key={`${v}${s}`} style={{ verticalAlign: "top", background: "rgba(11,14,20,0.55)", borderRadius: 12, padding: 8 }}>
                  <Cell layout={cellLayout(fields, v, s)} glass={glass} />
                </td>
              )))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
