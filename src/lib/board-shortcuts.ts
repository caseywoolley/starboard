export type BoardShortcutAction = "focusSearch" | "newCard" | "save" | "exit" | "cancelExit";

export type BoardShortcutContext = {
  searchMode: boolean;
  saveModalOpen: boolean;
  exitModalOpen: boolean;
};

export type ShortcutKeyEvent = {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  /** True when focus is in a text field, so bare-letter shortcuts stay typeable. */
  typing?: boolean;
};

export const SHORTCUT_HINTS = {
  focusSearch: "/",
  newCard: "N",
  save: "⌘S",
  exit: "Esc",
} as const;

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable === true;
}

/** Alt+1…9 on the board jumps to that dashboard page (index), else null. Uses
 *  `code` because macOS Option turns digits into symbols in `key`. */
export function resolveDashboardShortcut(e: ShortcutKeyEvent & { code?: string }, ctx: BoardShortcutContext): number | null {
  if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || ctx.searchMode || ctx.saveModalOpen || ctx.exitModalOpen) return null;
  const m = (e.code ?? "").match(/^Digit([1-9])$/) ?? e.key.match(/^([1-9])$/);
  return m ? Number(m[1]) - 1 : null;
}

/** Maps a keydown on the board to an action, or null to let it through. */
export function resolveBoardShortcut(e: ShortcutKeyEvent, ctx: BoardShortcutContext): BoardShortcutAction | null {
  const mod = !!(e.metaKey || e.ctrlKey);
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const modalOpen = ctx.saveModalOpen || ctx.exitModalOpen;

  if (key === "Escape") {
    if (ctx.exitModalOpen) return "cancelExit";
    if (ctx.saveModalOpen) return null;
    return ctx.searchMode ? "exit" : null;
  }

  if (modalOpen) return null;

  if (mod && !e.altKey && key === "k") return "focusSearch";
  if (mod && !e.altKey && (key === "s" || key === "Enter")) return ctx.searchMode ? "save" : null;

  if (mod || e.altKey || e.typing) return null;
  if (key === "/") return "focusSearch";
  if (key === "n" && !e.shiftKey && !ctx.searchMode) return "newCard";
  return null;
}
