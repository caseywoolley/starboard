import { describe, it, expect } from "vitest";
import { resolveBoardShortcut, type BoardShortcutContext } from "@/lib/board-shortcuts";

const board: BoardShortcutContext = { searchMode: false, saveModalOpen: false, exitModalOpen: false };
const searching: BoardShortcutContext = { ...board, searchMode: true };

describe("resolveBoardShortcut", () => {
  it("opens search with / or Mod+K, and starts a new card with N on the board", () => {
    expect(resolveBoardShortcut({ key: "/" }, board)).toBe("focusSearch");
    expect(resolveBoardShortcut({ key: "k", metaKey: true }, board)).toBe("focusSearch");
    expect(resolveBoardShortcut({ key: "K", ctrlKey: true }, board)).toBe("focusSearch");
    expect(resolveBoardShortcut({ key: "n" }, board)).toBe("newCard");
    expect(resolveBoardShortcut({ key: "N" }, board)).toBe("newCard");
  });

  it("never steals bare letters while the user is typing", () => {
    expect(resolveBoardShortcut({ key: "/", typing: true }, board)).toBeNull();
    expect(resolveBoardShortcut({ key: "n", typing: true }, board)).toBeNull();
    // Modifier shortcuts still work from inside the omnibar.
    expect(resolveBoardShortcut({ key: "s", metaKey: true, typing: true }, searching)).toBe("save");
  });

  it("saves with Mod+S / Mod+Enter only during a search session", () => {
    expect(resolveBoardShortcut({ key: "s", ctrlKey: true }, searching)).toBe("save");
    expect(resolveBoardShortcut({ key: "Enter", metaKey: true }, searching)).toBe("save");
    expect(resolveBoardShortcut({ key: "s", ctrlKey: true }, board)).toBeNull();
    expect(resolveBoardShortcut({ key: "n" }, searching)).toBeNull();
  });

  it("routes Escape to the right layer", () => {
    expect(resolveBoardShortcut({ key: "Escape" }, searching)).toBe("exit");
    expect(resolveBoardShortcut({ key: "Escape" }, board)).toBeNull();
    expect(resolveBoardShortcut({ key: "Escape" }, { ...searching, saveModalOpen: true })).toBeNull();
    expect(resolveBoardShortcut({ key: "Escape" }, { ...searching, exitModalOpen: true })).toBe("cancelExit");
  });

  it("ignores board shortcuts while a dialog is open", () => {
    const modal = { ...searching, saveModalOpen: true };
    expect(resolveBoardShortcut({ key: "s", metaKey: true }, modal)).toBeNull();
    expect(resolveBoardShortcut({ key: "/" }, modal)).toBeNull();
  });
});
