import type { OmnibarToken } from "@/types/omnibar";
import type { FilterRules, DisplaySettings } from "@/types";
import { compileTokens } from "@/lib/omnibar-compiler";

export type SessionState = {
  searchMode: boolean;
  editingId: string | null;
  collectionName: string;
  tokens: OmnibarToken[];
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
    snapshot: { tokens: "[]", name: "" },
    sessionKey: 0,
    exitModalOpen: false,
    saveModalOpen: false,
  };
}

export function isDirty(s: SessionState): boolean {
  return serialize(s.tokens) !== s.snapshot.tokens || s.collectionName !== s.snapshot.name;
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

function closed(prev: SessionState): SessionState {
  return {
    ...initialSessionState(),
    sessionKey: prev.sessionKey, // keep key monotonic; open actions bump it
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
        snapshot: { tokens: "[]", name: "" },
        sessionKey: state.sessionKey + 1,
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
        snapshot: { tokens: serialize(action.tokens), name: action.name },
        sessionKey: state.sessionKey + 1,
        exitModalOpen: false,
        saveModalOpen: false,
      };
    case "setTokens":
      return { ...state, tokens: action.tokens };
    case "setName":
      return { ...state, collectionName: action.name };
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
