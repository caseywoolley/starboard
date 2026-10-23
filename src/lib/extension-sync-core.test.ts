import { describe, it, expect } from "vitest";
import { buildVisitIndex, collectUrlNodes, compactQueue, matchVisit, MAX_URL_LENGTH, planPull, planReconcile, remainingQueue, syncableUrl } from "../../extension/lib/sync-core.js";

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

    it("matches a bookmark visit by the URL it started at when the site redirects", () => {
      const nav = { ...base, url: "https://github.com/login?return_to=%2Fstarred", transitionType: "auto_bookmark" };
      expect(matchVisit(nav)).toBeNull();
      expect(matchVisit({ ...nav, requestedUrl: "http://github.com" })).toBe("l1");
    });
  });

  describe("remainingQueue", () => {
    it("drops only the changes that were pushed, keeping edits made during the push", () => {
      const created = { op: "upsert", browserId: "1", url: "https://a.com", title: "", changedAt: 1, cid: "c1" } as const;
      const other = { op: "upsert", browserId: "2", url: "https://b.com", title: "B", changedAt: 2, cid: "c2" } as const;
      const renamed = { op: "upsert", browserId: "1", url: "https://a.com", title: "A", changedAt: 3, cid: "c3" } as const;
      const legacy = { op: "delete", browserId: "3", changedAt: 4 } as const;
      expect(remainingQueue([created, other, legacy, renamed], [created, other, legacy], new Set(["1", "3"]))).toEqual([other, renamed]);
    });
  });

  describe("syncableUrl", () => {
    it("accepts normal web URLs and rejects oversize or non-web ones", () => {
      expect(syncableUrl("https://a.com/x")).toBe(true);
      expect(syncableUrl("http://a.com/")).toBe(true);
      expect(syncableUrl("javascript:void(0)")).toBe(false);
      expect(syncableUrl("not a url")).toBe(false);
      expect(syncableUrl("https://a.com/".padEnd(MAX_URL_LENGTH + 1, "x"))).toBe(false);
      expect(syncableUrl("https://a.com/".padEnd(MAX_URL_LENGTH, "x"))).toBe(true);
    });
  });

  describe("planReconcile", () => {
    const node = (id: string, url: string, title = id, dateAdded = 50) => ({ id, url, title, dateAdded });
    const entry = (linkId: string, url: string, title: string, bookmark = true) => ({
      linkId, url, title, syncedAt: 100, ...(bookmark ? { bookmarkUrl: url, bookmarkTitle: title } : null),
    });

    it("queues bookmarks Starboard has never seen, skipping queued and non-web ones", () => {
      const { changes, unmap } = planReconcile({
        nodes: [node("1", "https://a.com"), node("2", "https://b.com"), node("3", "javascript:void(0)")],
        map: {},
        queue: [{ op: "upsert", browserId: "2", url: "https://b.com", title: "2", changedAt: 1 }],
        now: 999,
      });
      expect(changes).toEqual([{ op: "upsert", browserId: "1", url: "https://a.com", title: "1", changedAt: 50 }]);
      expect(unmap).toEqual([]);
    });

    it("pushes bookmarks edited since their last sync, but never a Starboard title the bookmark didn't change", () => {
      const { changes } = planReconcile({
        nodes: [node("1", "https://a.com", "Renamed"), node("2", "https://b.com", "Browser title"), node("3", "https://c.com", "Mine")],
        map: {
          "1": entry("l1", "https://a.com", "A"),
          "2": { linkId: "l2", url: "https://b.com", title: "Curated", syncedAt: 1, bookmarkUrl: "https://b.com", bookmarkTitle: "Browser title" },
          "3": entry("l3", "https://c.com", "Curated", false),
        },
        queue: [],
        now: 999,
      });
      expect(changes).toEqual([{ op: "upsert", browserId: "1", url: "https://a.com", title: "Renamed", changedAt: 999 }]);
    });

    it("deletes links whose bookmark vanished, unless another bookmark still holds the link or URL", () => {
      const { changes, unmap } = planReconcile({
        nodes: [node("4", "https://b.com"), node("9", "https://www.c.com/")],
        map: {
          "1": entry("l1", "https://a.com", "A"),
          "2": entry("l2", "https://b.com", "B"),
          "4": entry("l2", "https://b.com", "4"),
          "3": entry("l3", "https://c.com", "C"),
        },
        queue: [],
        now: 999,
      });
      expect(changes).toEqual([
        { op: "upsert", browserId: "9", url: "https://www.c.com/", title: "9", changedAt: 50 },
        { op: "delete", browserId: "1", changedAt: 999 },
      ]);
      expect(unmap.sort()).toEqual(["2", "3"]);
    });

    it("only unmaps when the Starboard folder itself disappeared", () => {
      const { changes, unmap } = planReconcile({ nodes: [], map: { "1": entry("l1", "https://a.com", "A") }, queue: [], now: 1, keepMissing: true });
      expect(changes).toEqual([]);
      expect(unmap).toEqual(["1"]);
    });

    it("skips a 2,800-char URL without queueing it or deleting its mapping", () => {
      const huge = `https://draw.io/#${"R".repeat(2800)}`;
      const { changes, unmap } = planReconcile({
        nodes: [node("1", huge), node("2", "https://ok.com")],
        map: { "1": entry("l1", "https://draw.io/", "Draw") },
        queue: [],
        now: 999,
      });
      expect(changes).toEqual([{ op: "upsert", browserId: "2", url: "https://ok.com", title: "2", changedAt: 50 }]);
      expect(unmap).toEqual([]);
    });

    it("never queues an oversize URL Starboard hasn't seen", () => {
      const huge = `https://draw.io/#${"R".repeat(2800)}`;
      const { changes } = planReconcile({ nodes: [node("1", huge)], map: {}, queue: [], now: 999 });
      expect(changes).toEqual([]);
    });
  });
});
