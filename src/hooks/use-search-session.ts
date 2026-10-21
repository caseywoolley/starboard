"use client";

import { useCallback, useMemo, useReducer } from "react";
import type { OmnibarToken } from "@/types/omnibar";
import { compileTokens } from "@/lib/omnibar-compiler";
import {
  initialSessionState,
  sessionReducer,
  isDirty as isDirtyCore,
  buildSavePayload,
  type SavePayload,
} from "@/lib/search-session-core";

type SessionCollection = { id: string; name: string; omnibarTokens: OmnibarToken[] };

type Options = {
  getCollection: (id: string) => SessionCollection | null;
  onCreate: (payload: SavePayload) => Promise<void>;
  onUpdate: (id: string, payload: SavePayload) => Promise<void>;
};

export function useSearchSession(opts: Options) {
  const { getCollection, onCreate, onUpdate } = opts;
  const [state, dispatch] = useReducer(sessionReducer, undefined, initialSessionState);

  const { filters, display } = useMemo(() => compileTokens(state.tokens), [state.tokens]);
  const isDirty = useMemo(() => isDirtyCore(state), [state]);

  const enterSearch = useCallback(() => dispatch({ kind: "enterSearch" }), []);
  const editCollection = useCallback((id: string) => {
    const col = getCollection(id);
    dispatch({ kind: "editCollection", id, name: col?.name ?? "", tokens: col?.omnibarTokens ?? [] });
  }, [getCollection]);
  const setTokens = useCallback((tokens: OmnibarToken[]) => dispatch({ kind: "setTokens", tokens }), []);
  const setCollectionName = useCallback((name: string) => dispatch({ kind: "setName", name }), []);
  /** Text typed in the omnibar that has not been committed to a pill yet. */
  const setLiveText = useCallback((text: string) => dispatch({ kind: "setLiveText", text }), []);
  const requestExit = useCallback(() => dispatch({ kind: "requestExit" }), []);
  const confirmExit = useCallback(() => {
    dispatch({ kind: "confirmExit" });
    if (typeof window !== "undefined" && window.location.search.includes("edit=")) {
      window.history.replaceState({}, "", "/");
    }
  }, []);
  const cancelExit = useCallback(() => dispatch({ kind: "cancelExit" }), []);
  const openSaveModal = useCallback(() => dispatch({ kind: "openSaveModal" }), []);
  const closeSaveModal = useCallback(() => dispatch({ kind: "closeSaveModal" }), []);
  const reset = useCallback(() => dispatch({ kind: "reset" }), []);

  /** `tokens` overrides the session's tokens (e.g. freshly committed typed text). */
  const save = useCallback(async (name: string, tokens?: OmnibarToken[]) => {
    const payload = buildSavePayload(tokens ? { ...state, tokens } : state, name);
    if (state.editingId) await onUpdate(state.editingId, payload);
    else await onCreate(payload);
    dispatch({ kind: "reset" });
  }, [state, onCreate, onUpdate]);

  // While editing an existing card, keep it untouched and save the current
  // filters as a brand-new card instead.
  const saveAsNew = useCallback(async (name: string, tokens?: OmnibarToken[]) => {
    await onCreate(buildSavePayload(tokens ? { ...state, tokens } : state, name));
    dispatch({ kind: "reset" });
  }, [state, onCreate]);

  // For the omnibar-focus path that force-opens search without resetting tokens.
  const setSearchMode = useCallback((on: boolean) => {
    if (on && !state.searchMode) dispatch({ kind: "enterSearch" });
    else if (!on) dispatch({ kind: "reset" });
  }, [state.searchMode]);

  return {
    searchMode: state.searchMode,
    editingId: state.editingId,
    collectionName: state.collectionName,
    tokens: state.tokens,
    sessionKey: state.sessionKey,
    exitModalOpen: state.exitModalOpen,
    saveModalOpen: state.saveModalOpen,
    filters, display, isDirty,
    enterSearch, editCollection, setTokens, setCollectionName, setLiveText,
    requestExit, confirmExit, cancelExit, save, saveAsNew, reset,
    openSaveModal, closeSaveModal, setSearchMode,
  };
}
