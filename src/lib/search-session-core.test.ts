import { describe, it, expect } from "vitest";
import {
  initialSessionState,
  sessionReducer,
  isDirty,
  buildSavePayload,
  type SessionState,
} from "./search-session-core";
import type { OmnibarToken } from "@/types/omnibar";

const sortAsc: OmnibarToken = { type: "sort", id: "s1", field: "title", direction: "asc" };

function open(state: SessionState, tokens: OmnibarToken[], name: string, id: string | null): SessionState {
  return sessionReducer(state, id
    ? { kind: "editCollection", id, name, tokens }
    : { kind: "enterSearch" });
}

describe("search-session-core", () => {
  it("starts closed and clean", () => {
    const s = initialSessionState();
    expect(s.searchMode).toBe(false);
    expect(s.editingId).toBeNull();
    expect(isDirty(s)).toBe(false);
  });

  it("enterSearch opens with empty tokens", () => {
    const s = sessionReducer(initialSessionState(), { kind: "enterSearch" });
    expect(s.searchMode).toBe(true);
    expect(s.editingId).toBeNull();
    expect(s.tokens).toEqual([]);
    // Entering from the board keeps the mounted (already empty) omnibar.
    expect(s.sessionKey).toBe(0);
  });

  it("closing a session remounts the omnibar; re-entering does not", () => {
    let s = sessionReducer(initialSessionState(), { kind: "enterSearch" });
    s = sessionReducer(s, { kind: "setTokens", tokens: [sortAsc] });
    s = sessionReducer(s, { kind: "confirmExit" });
    expect(s.sessionKey).toBe(1);
    expect(s.tokens).toEqual([]);
    const reopened = sessionReducer(s, { kind: "enterSearch" });
    expect(reopened.sessionKey).toBe(1);
    const edit = sessionReducer(reopened, { kind: "editCollection", id: "c1", name: "R", tokens: [sortAsc] });
    expect(edit.sessionKey).toBe(2);
  });

  it("editCollection loads tokens, clean until changed", () => {
    const s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    expect(s.searchMode).toBe(true);
    expect(s.editingId).toBe("c1");
    expect(s.tokens).toEqual([sortAsc]);
    expect(s.collectionName).toBe("Reading");
    expect(isDirty(s)).toBe(false);
  });

  it("changing tokens marks dirty", () => {
    let s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    s = sessionReducer(s, { kind: "setTokens", tokens: [] });
    expect(isDirty(s)).toBe(true);
  });

  it("changing name marks dirty", () => {
    let s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    s = sessionReducer(s, { kind: "setName", name: "Later" });
    expect(isDirty(s)).toBe(true);
  });

  it("requestExit opens modal when dirty, resets when clean", () => {
    let s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    s = sessionReducer(s, { kind: "setTokens", tokens: [] });
    s = sessionReducer(s, { kind: "requestExit" });
    expect(s.exitModalOpen).toBe(true);
    expect(s.searchMode).toBe(true);

    s = sessionReducer(s, { kind: "confirmExit" });
    expect(s.exitModalOpen).toBe(false);
    expect(s.searchMode).toBe(false);
    expect(s.editingId).toBeNull();
  });

  it("requestExit on a clean session resets immediately", () => {
    let s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    s = sessionReducer(s, { kind: "requestExit" });
    expect(s.searchMode).toBe(false);
    expect(s.exitModalOpen).toBe(false);
  });

  it("text typed in the omnibar marks dirty", () => {
    let s = sessionReducer(initialSessionState(), { kind: "enterSearch" });
    expect(isDirty(s)).toBe(false);
    s = sessionReducer(s, { kind: "setLiveText", text: "react" });
    expect(s.liveText).toBe("react");
    expect(isDirty(s)).toBe(true);

    s = sessionReducer(s, { kind: "requestExit" });
    expect(s.exitModalOpen).toBe(true);
    expect(s.searchMode).toBe(true);
  });

  it("whitespace-only text is not dirty", () => {
    let s = sessionReducer(initialSessionState(), { kind: "enterSearch" });
    s = sessionReducer(s, { kind: "setLiveText", text: "   " });
    expect(isDirty(s)).toBe(false);
  });

  it("live text is cleared when a session opens", () => {
    let s = sessionReducer(initialSessionState(), { kind: "enterSearch" });
    s = sessionReducer(s, { kind: "setLiveText", text: "react" });
    s = sessionReducer(s, { kind: "confirmExit" });
    expect(s.liveText).toBe("");

    const reopened = sessionReducer(s, { kind: "enterSearch" });
    expect(reopened.liveText).toBe("");
    expect(isDirty(reopened)).toBe(false);
  });

  it("buildSavePayload compiles rules + carries tokens", () => {
    const s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    const payload = buildSavePayload(s, "Reading");
    expect(payload.omnibarTokens).toEqual([sortAsc]);
    expect(payload.filterRules).toBeDefined();
    expect(payload.displaySettings).toBeDefined();
    expect(payload.filterRules.sort).toEqual({ field: "title", direction: "asc" });
  });
});
