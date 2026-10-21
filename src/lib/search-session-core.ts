import type { OmnibarToken } from "@/types/omnibar";
import type { FilterRules, DisplaySettings } from "@/types";
import { compileTokens } from "@/lib/omnibar-compiler";

export type SessionState = {
  searchMode: boolean;
  editingId: string | null;
  collectionName: string;
  tokens: OmnibarToken[];
  /** Text typed in the omnibar that is not committed to a pill yet. */
  liveText: string;
  /** Serialized committed tokens + name captured when the session opened. */
  snapshot: { tokens: string; name: string };
  sessionKey: number;
  exitModalOpen: boolean;
  saveModalOpen: boolean;
};

export type SessionAction =
  | { kind: "enterSearch" }
  | { kind: "editCollection"; id: string; name: string; tokens: OmnibarToken[] }
  | { kind: "setTokens"; tokens: OmnibarToken[] }
  | { kind: "setName"; name: string }
  | { kind: "setLiveText"; text: string }
  | { kind: "requestExit" }
  | { kind: "confirmExit" }
  | { kind: "cancelExit" }
  | { kind: "openSaveModal" }
  | { kind: "closeSaveModal" }
  | { kind: "reset" };

export type SavePayload = {
  name: string;
  omnibarTokens: OmnibarToken[];
  filterRules: FilterRules;
  displaySettings: DisplaySettings;
};

const serialize = (tokens: OmnibarToken[]) => JSON.stringify(tokens);

export function initialSessionState(): SessionState {
  return {
    searchMode: false,
    editingId: null,
    collectionName: "",
    tokens: [],
    liveText: "",
    snapshot: { tokens: "[]", name: "" },
    sessionKey: 0,
    exitModalOpen: false,
    saveModalOpen: false,
  };
}

/**
 * A session is dirty when it holds work that is not saved anywhere yet:
 * changed pills, a renamed collection, or text that is still typed in the
 * omnibar (it is not a pill yet, but it would be lost when the modal closes).
 */
export function isDirty(s: SessionState): boolean {
  return (
    serialize(s.tokens) !== s.snapshot.tokens ||
    s.collectionName !== s.snapshot.name ||
    s.liveText.trim() !== ""
  );
}

export function buildSavePayload(s: SessionState, name: string): SavePayload {
  const compiled = compileTokens(s.tokens);
  return {
    name,
    omnibarTokens: s.tokens,
    filterRules: compiled.filters,
    displaySettings: compiled.display,
  };
}

// The Omnibar is keyed by sessionKey. Closing a session bumps it, so the
// board always shows a fresh, empty omnibar; entering search from the board
// must NOT bump it, or focusing the search bar would remount the input and
// drop focus (and the user's first keystrokes) mid-click.
function closed(prev: SessionState): SessionState {
  return {
    ...initialSessionState(),
    sessionKey: prev.sessionKey + 1,
  };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.kind) {
    case "enterSearch":
      return {
        ...state,
        searchMode: true,
        editingId: null,
        collectionName: "",
        tokens: [],
        liveText: "",
        snapshot: { tokens: "[]", name: "" },
        sessionKey: state.searchMode ? state.sessionKey + 1 : state.sessionKey,
        exitModalOpen: false,
        saveModalOpen: false,
      };
    case "editCollection":
      return {
        ...state,
        searchMode: true,
        editingId: action.id,
        collectionName: action.name,
        tokens: action.tokens,
        liveText: "",
        snapshot: { tokens: serialize(action.tokens), name: action.name },
        sessionKey: state.sessionKey + 1,
        exitModalOpen: false,
        saveModalOpen: false,
      };
    case "setTokens":
      return { ...state, tokens: action.tokens };
    case "setName":
      return { ...state, collectionName: action.name };
    case "setLiveText":
      return { ...state, liveText: action.text };
    case "requestExit":
      return isDirty(state) ? { ...state, exitModalOpen: true } : closed(state);
    case "confirmExit":
      return closed(state);
    case "cancelExit":
      return { ...state, exitModalOpen: false };
    case "openSaveModal":
      return { ...state, saveModalOpen: true };
    case "closeSaveModal":
      return { ...state, saveModalOpen: false };
    case "reset":
      return closed(state);
    default:
      return state;
  }
}
