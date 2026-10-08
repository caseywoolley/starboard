import { describe, it, expect } from "vitest";
import { buildVisitIndex, collectUrlNodes, compactQueue, matchVisit, planPull } from "../../extension/lib/sync-core.js";

const link = (id: string, url: string, title = id, updatedAt = 100) => ({ id, url, title, updatedAt });

describe("extension sync core", () => {
  it("indexes links by normalized URL for local visit matching", () => {
    expect(buildVisitIndex([link("a", "https://www.github.com/"), link("b", "chrome://x")])).toEqual({ "github.com": "a" });
  });

  it("flattens URL bookmarks out of a tree", () => {
    const tree = [{ id: "0", children: [{ id: "1", title: "Bar", children: [{ id: "5", url: "https://a.com", title: "A", parentId: "1" }] }] }];
    expect(collectUrlNodes(tree).map((n: { id: string }) => n.id)).toEqual(["5"]);
  });

  it("keeps only the latest queued change per bookmark", () => {
    const q = [
      { op: "upsert", browserId: "1", url: "https://a.com", title: "A", changedAt: 1 },
      { op: "upsert", browserId: "2", url: "https://b.com", title: "B", changedAt: 2 },
      { op: "delete", browserId: "1", changedAt: 3 },
    ] as const;
    expect(compactQueue([...q])).toEqual([q[2], q[1]]);
  });

  describe("planPull", () => {
    const map = {
      b1: { linkId: "l1", url: "https://a.com", title: "A", syncedAt: 100 },
      b2: { linkId: "l2", url: "https://b.com", title: "B", syncedAt: 100 },
      b3: { linkId: "gone", url: "https://c.com", title: "C", syncedAt: 100 },
    };

    it("applies newer server edits, removes server deletions, mirrors unmapped links", () => {
      const plan = planPull({
        links: [link("l1", "https://a.com", "A renamed", 200), link("l2", "https://b.com", "B", 100), link("l4", "https://d.com")],
        map,
        pending: new Set(),
        mirror: true,
      });
      expect(plan.update.map((u: { browserId: string }) => u.browserId)).toEqual(["b1"]);
      expect(plan.remove).toEqual(["b3"]);
      expect(plan.create.map((l: { id: string }) => l.id)).toEqual(["l4"]);
    });

    it("never touches bookmarks with unsent local changes (local edit is newer)", () => {
      const plan = planPull({ links: [link("l1", "https://a.com", "Server", 999)], map, pending: new Set(["b1", "b3"]), mirror: false });
      expect(plan.update).toEqual([]);
      expect(plan.remove).toEqual(["b2"]);
      expect(plan.create).toEqual([]);
    });
  });

  describe("matchVisit", () => {
    const base = { appOrigin: "https://starboard.app", index: { "github.com": "l1" }, recent: {}, now: 1_000_000 };

    it("matches only known links", () => {
      expect(matchVisit({ ...base, url: "https://github.com/", transitionType: "typed" })).toBe("l1");
      expect(matchVisit({ ...base, url: "https://unknown.com/", transitionType: "typed" })).toBeNull();
    });

    it("skips reloads, back/forward and recent duplicates", () => {
      expect(matchVisit({ ...base, url: "https://github.com", transitionType: "reload" })).toBeNull();
      expect(matchVisit({ ...base, url: "https://github.com", transitionType: "link", transitionQualifiers: ["forward_back"] })).toBeNull();
      expect(matchVisit({ ...base, url: "https://github.com", recent: { l1: base.now - 10_000 } })).toBeNull();
    });

    it("skips clicks from the Starboard dashboard, which already counts them", () => {
      expect(matchVisit({ ...base, url: "https://github.com", transitionType: "link", previousUrl: "https://starboard.app/" })).toBeNull();
      expect(matchVisit({ ...base, url: "https://github.com", transitionType: "link", openerUrl: "https://starboard.app/" })).toBeNull();
      expect(matchVisit({ ...base, url: "https://github.com", transitionType: "typed", previousUrl: "https://starboard.app/" })).toBe("l1");
    });
  });
});
