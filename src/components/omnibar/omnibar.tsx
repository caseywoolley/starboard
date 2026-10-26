"use client";

import { useState, useRef, useCallback, useMemo, useEffect, useLayoutEffect } from "react";
import type { DisplayElement, OmnibarToken } from "@/types/omnibar";
import { currentSort, isDisplayControlToken, withShownElements, withSort, withViewSetting, type SortChoice, type ViewSettingKey } from "@/lib/display-tokens";
import type { FilterRules, DisplaySettings } from "@/types/index";
import { compileTokens } from "@/lib/omnibar-compiler";
import { parseInput } from "@/lib/omnibar-parser";
import { naturalTokens } from "@/lib/omnibar-natural";
import {
  getKeySuggestions,
  getValueSuggestions,
  paramToToken,
  type ValueSuggestion,
  type OmnibarParam,
  type OmnibarParamOption,
} from "@/lib/omnibar-parameters";
import { SearchIcon } from "@/components/icons";
import { OmnibarInput } from "./omnibar-input";
import { OmnibarPillList } from "./omnibar-pill-list";
import { OmnibarKeyDropdown } from "./omnibar-autocomplete";
import { OmnibarDisplayControls } from "./omnibar-display-controls";
import { OmnibarDropdownPortal, useAnchorRect } from "./omnibar-dropdown-portal";
import type { GlassTheme } from "@/lib/glass-theme";

type OmnibarProps = {
  onChange: (result: { filters: FilterRules; display: DisplaySettings }) => void;
  initialTokens?: OmnibarToken[];
  className?: string;
  totalCount?: number;
  glassStyle?: GlassTheme;
  onSearchModeChange?: (active: boolean) => void;
  onTokensChange?: (tokens: OmnibarToken[]) => void;
  /** Reports the raw text typed in the input (not committed to a pill yet). */
  onInputChange?: (text: string) => void;
  activeAreaRef?: React.RefObject<HTMLElement | null>;
  isModalOpen?: boolean;
  searchbarRef?: React.RefObject<HTMLDivElement | null>;
  active?: boolean;
  /** dynamic value suggestions for text keys (tags/domains) */
  dynamicSuggestions?: (param: OmnibarParam, query: string) => OmnibarParamOption[];
  /** Filled with a function that commits typed text as pills and returns all tokens. */
  commitRef?: React.RefObject<(() => OmnibarToken[]) | null>;
  /** Clean view treats Escape as modal dismissal; see the effect below. */
  cleanView?: boolean;
};

export function Omnibar({
  onChange,
  initialTokens,
  className,
  totalCount,
  glassStyle,
  onSearchModeChange,
  onTokensChange,
  onInputChange,
  activeAreaRef,
  isModalOpen,
  searchbarRef,
  active,
  dynamicSuggestions,
  commitRef,
  cleanView,
}: OmnibarProps) {
  const [tokens, setTokens] = useState<OmnibarToken[]>(initialTokens ?? []);
  const [inputValue, setInputValue] = useState("");
  const [keySel, setKeySel] = useState(0);
  const [isFocused, setIsFocused] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // Map of pill id -> intended key for freshly-inserted (still empty) pills.
  const [pendingKey, setPendingKey] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownPortalRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (active) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsFocused(false);
  }, [active]);
  useEffect(() => { onTokensChange?.(tokens); }, [tokens, onTokensChange]);
  // Typed text that is not a pill yet is still unsaved work: report it so the
  // session knows the search is dirty before the modal is dismissed.
  useEffect(() => { onInputChange?.(inputValue); }, [inputValue, onInputChange]);

  // Live filtering: unparsed input text is a temp global query token
  // Live filtering previews exactly what Enter will commit (natural-language pills + text).
  const compiled = useMemo(() => {
    const text = inputValue.trim();
    return compileTokens(text && !text.includes(":") ? [...tokens, ...naturalTokens(text)] : text
      ? [...tokens, { type: "text-search" as const, id: "__live__", field: "global" as const, value: text, exact: false, negated: false }]
      : tokens);
  }, [tokens, inputValue]);

  useEffect(() => { onChange(compiled); }, [compiled, onChange]);

  // View/size/show/sort live in the display controls, not as pills.
  const pillTokens = useMemo(() => tokens.filter((t) => !isDisplayControlToken(t)), [tokens]);

  // Key suggestions — only show when the user is actively typing a query.
  // An empty input (e.g. after all pills are completed) yields no live
  // suggestions, so the dropdown stays closed.
  const keySuggestions = useMemo(
    () => (isFocused && inputValue.trim() ? getKeySuggestions(inputValue) : []),
    [isFocused, inputValue]
  );
  const valueSuggestions = useMemo(
    () => (isFocused && inputValue.trim() ? getValueSuggestions(inputValue, dynamicSuggestions) : []),
    [isFocused, inputValue, dynamicSuggestions]
  );
  const suggestionCount = keySuggestions.length + valueSuggestions.length;
  const suggestionsOpen = isFocused && suggestionCount > 0 && !editingId;
  // The suggestion panel is portaled to <body>: inside the search modal it
  // would be painted under the modal's own panels.
  const suggestionRect = useAnchorRect(suggestionsOpen, barRef);

  // In clean view Escape dismisses the quick-search modal. If the suggestion
  // dropdown is open, the first Escape only closes that so the second Escape
  // can close the modal. Capture phase keeps the board shortcut from also
  // consuming this key press.
  useEffect(() => {
    if (!cleanView || !suggestionsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setIsFocused(false);
      inputRef.current?.blur();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [cleanView, suggestionsOpen]);
  // The top suggestion is highlighted by default; arrowing marks an explicit choice.
  const [keyNavigated, setKeyNavigated] = useState(false);

  // Insert a new editing pill for a chosen key (empty value)
  const insertKey = useCallback((param: OmnibarParam) => {
    const id = crypto.randomUUID();
    // Placeholder token: a global text-search with empty value won't match;
    // it is immediately replaced on commit. The pill uses pendingKey to render.
    const seed: OmnibarToken = { type: "text-search", id, field: "global", value: "", exact: false, negated: false };
    setPendingKey((prev) => ({ ...prev, [id]: param.key }));
    setTokens((prev) => [...prev, seed]);
    setEditingId(id);
    setInputValue("");
    inputRef.current?.blur();
  }, []);

  const insertValue = useCallback(({ param, option }: ValueSuggestion) => {
    const token = paramToToken(param, option.value);
    if (!token) return;
    setTokens((prev) => [...prev, token]);
    setInputValue("");
    setKeySel(0);
    setKeyNavigated(false);
  }, []);

  const pick = useCallback((i: number) => {
    if (i < keySuggestions.length) insertKey(keySuggestions[i]);
    else if (valueSuggestions[i - keySuggestions.length]) insertValue(valueSuggestions[i - keySuggestions.length]);
  }, [keySuggestions, valueSuggestions, insertKey, insertValue]);

  const handleInputChange = useCallback((value: string) => {
    setInputValue(value);
    setKeySel(0);
    setKeyNavigated(false);
  }, []);

  // Enter on plain input: key:value shorthand or free text -> token
  const handleParse = useCallback(() => {
    if (!inputValue.trim()) return;
    const result = parseInput(inputValue, tokens);
    setTokens(result.tokens);
    setInputValue(result.remainingText);
  }, [inputValue, tokens]);

  // Saving commits half-typed text as a pill first, so what the user sees in
  // the results is exactly what the collection stores. Synchronous, so the
  // caller can save (or open the dialog) with the final tokens in one render.
  const commitInput = useCallback((): OmnibarToken[] => {
    if (!inputValue.trim()) return tokens;
    const result = parseInput(inputValue, tokens);
    setTokens(result.tokens);
    setInputValue(result.remainingText);
    return result.tokens;
  }, [inputValue, tokens]);
  useLayoutEffect(() => {
    if (!commitRef) return;
    commitRef.current = commitInput;
    return () => { commitRef.current = null; };
  }, [commitRef, commitInput]);

  const handleKeyDropdownKeys = useCallback((e: React.KeyboardEvent): boolean => {
    // Backspace-to-edit must work whether or not the suggestion dropdown is
    // open: when the input is empty, focus the last pill for editing.
    if (e.key === "Backspace" && inputValue === "" && pillTokens.length > 0) {
      e.preventDefault();
      setEditingId(pillTokens[pillTokens.length - 1].id);
      return true;
    }
    if (suggestionCount === 0) return false;
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); setKeyNavigated(true); setKeySel((i) => (i + 1) % suggestionCount); return true;
      case "ArrowUp": e.preventDefault(); setKeyNavigated(true); setKeySel((i) => (i - 1 + suggestionCount) % suggestionCount); return true;
      case "Tab":
        if (e.shiftKey) return false;
        e.preventDefault(); pick(keySel < suggestionCount ? keySel : 0); return true;
      case "Enter": {
        // Tab accepts a suggestion; Enter commits what was typed (parsed as
        // natural language) unless the user picked a suggestion or typed a key name.
        const typed = inputValue.trim().toLowerCase();
        const exact = keySuggestions.find((p) => p.key === typed || p.label.toLowerCase() === typed || p.aliases.includes(typed));
        if (keyNavigated) { e.preventDefault(); pick(keySel); return true; }
        if (exact) { e.preventDefault(); insertKey(exact); return true; }
        return false;
      }
    }
    return false;
  }, [suggestionCount, keySuggestions, keySel, keyNavigated, inputValue, pillTokens, insertKey, pick]);

  const clearPendingKey = useCallback((id: string) => {
    setPendingKey((prev) => {
      if (!(id in prev)) return prev;
      const rest = { ...prev };
      delete rest[id];
      return rest;
    });
  }, []);

  const handleUpdateToken = useCallback((updated: OmnibarToken) => {
    setTokens((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    clearPendingKey(updated.id);
  }, [clearPendingKey]);

  const handleRemoveToken = useCallback((id: string) => {
    setTokens((prev) => prev.filter((t) => t.id !== id));
    clearPendingKey(id);
    setEditingId((cur) => (cur === id ? null : cur));
    inputRef.current?.focus();
  }, [clearPendingKey]);

  const handleStartEdit = useCallback((id: string) => setEditingId(id), []);
  const handleCommitEdit = useCallback(() => {
    setEditingId(null);
    inputRef.current?.focus();
  }, []);

  const handleSetDisplay = useCallback((setting: ViewSettingKey, value: string) => {
    setTokens((prev) => withViewSetting(prev, setting, value));
  }, []);
  const handleSetShown = useCallback((elements: DisplayElement[]) => {
    setTokens((prev) => withShownElements(prev, elements));
  }, []);
  const handleSetSort = useCallback((sort: SortChoice) => {
    setTokens((prev) => withSort(prev, sort));
  }, []);
  const sort = useMemo(() => currentSort(tokens), [tokens]);

  const handleMoveToken = useCallback((activeId: string, overId: string) => {
    setTokens((prev) => {
      const oldIndex = prev.findIndex((t) => t.id === activeId);
      const newIndex = prev.findIndex((t) => t.id === overId);
      if (oldIndex === -1 || newIndex === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(oldIndex, 1);
      next.splice(newIndex, 0, moved);
      return next;
    });
  }, []);

  const handleFocus = useCallback(() => {
    setIsFocused(true);
    onSearchModeChange?.(true);
  }, [onSearchModeChange]);

  useEffect(() => {
    if (!isFocused) return;
    const handleClick = (e: MouseEvent) => {
      if (isModalOpen) return;
      const target = e.target as Node;
      const insideOmnibar = containerRef.current?.contains(target);
      const insideActiveArea = activeAreaRef?.current?.contains(target);
      // Dropdowns are portaled to <body>, so they live outside the omnibar.
      const insideDropdown = !!(target as Element)?.closest?.("[data-omnibar-dropdown]");
      if (!insideOmnibar && !insideActiveArea && !insideDropdown) setIsFocused(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [isFocused, isModalOpen, activeAreaRef]);

  const pillGlass = glassStyle
    ? {
        isLight: glassStyle.isLight, bg: glassStyle.bg, contentBg: glassStyle.contentBg, cardBg: glassStyle.cardBg,
        cardHoverBg: glassStyle.cardHoverBg, text: glassStyle.text, textSecondary: glassStyle.textSecondary,
        border: glassStyle.border,
      }
    : undefined;

  // Freshly inserted pills hold a placeholder global text-search token whose
  // tokenToParam() is null; the pill uses the `pendingKey` prop to know which
  // key it represents until the user commits a value.

  return (
    <div
      ref={(el) => {
        containerRef.current = el;
        if (searchbarRef) {
          (searchbarRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
        }
      }}
      className="relative w-full">
      <div className={`mx-auto relative ${className ?? "w-full"}`}>
        <div
          ref={barRef}
          className={`flex items-center flex-wrap gap-2 px-4 py-2.5 min-h-[46px] border rounded-t-xl ${
            isFocused && suggestionCount > 0 ? "border-b-0" : "rounded-xl"
          }`}
          style={{
            background: glassStyle?.bg ?? "rgba(0,0,0,0.2)",
            borderColor: isFocused ? (glassStyle?.isLight ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.2)") : (glassStyle?.border ?? "rgba(255,255,255,0.1)"),
            backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
            WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
            boxShadow: glassStyle?.cardShadow,
          }}
          onClick={() => { if (!editingId) inputRef.current?.focus(); }}
        >
          <SearchIcon className="w-4 h-4 shrink-0" style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.4)" }} />

          <OmnibarPillList
            tokens={pillTokens}
            editingId={editingId}
            pendingKeys={pendingKey}
            onMove={handleMoveToken}
            onUpdate={handleUpdateToken}
            onRemove={handleRemoveToken}
            onStartEdit={handleStartEdit}
            onCommitEdit={handleCommitEdit}
            glassStyle={pillGlass}
            dynamicSuggestions={dynamicSuggestions}
            dropdownPortalRef={dropdownPortalRef}
          />

          <div className="flex-1 min-w-[180px]">
            <OmnibarInput
              ref={inputRef}
              value={inputValue}
              onChange={handleInputChange}
              onParse={handleParse}
              onKeyDown={handleKeyDropdownKeys}
              onFocus={handleFocus}
              expanded={isFocused && suggestionCount > 0 && !editingId}
              glassStyle={glassStyle ? { isLight: glassStyle.isLight, text: glassStyle.text, textSecondary: glassStyle.textSecondary } : undefined}
            />
          </div>

          {totalCount !== undefined && (
            <span className="text-[11px] shrink-0" style={{ color: glassStyle?.textMuted ?? "rgba(255,255,255,0.3)" }}>
              {totalCount} links
            </span>
          )}
          {active && (
            <OmnibarDisplayControls display={compiled.display} onSet={handleSetDisplay} onSetShown={handleSetShown} sort={sort} onSetSort={handleSetSort} isLight={glassStyle?.isLight} />
          )}
        </div>
        <div ref={dropdownPortalRef} />
        {suggestionsOpen && (
          <OmnibarDropdownPortal rect={suggestionRect} testId="omnibar-suggestions">
            <OmnibarKeyDropdown
              options={keySuggestions}
              values={valueSuggestions}
              onSelectValue={insertValue}
              selectedIndex={keySel}
              onSelect={insertKey}
              onHover={setKeySel}
              glassStyle={pillGlass ? { ...pillGlass, blur: glassStyle?.blur, shadow: glassStyle?.cardShadow } : undefined}
            />
          </OmnibarDropdownPortal>
        )}
      </div>
    </div>
  );
}
