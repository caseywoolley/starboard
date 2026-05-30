"use client";

import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import { arrayMove } from "@dnd-kit/sortable";

import type { OmnibarToken } from "@/types/omnibar";
import type { FilterRules, DisplaySettings } from "@/types/index";
import { parseInput } from "@/lib/omnibar-parser";
import { compileTokens } from "@/lib/omnibar-compiler";
import { SearchIcon } from "@/components/icons";
import { OmnibarInput } from "./omnibar-input";
import { OmnibarSection } from "./omnibar-section";
import { getAutocompleteSuggestionsBySection, type AutocompleteOption } from "./omnibar-autocomplete";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getTokenSection(type: OmnibarToken["type"]): "display" | "filter" | "sort" {
  if (type === "sort") return "sort";
  if (type === "view-setting" || type === "display-elements") return "display";
  return "filter";
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type OmnibarProps = {
  onChange: (result: { filters: FilterRules; display: DisplaySettings }) => void;
  initialTokens?: OmnibarToken[];
  className?: string;
  totalCount?: number;
  glassStyle?: {
    bg: string;
    border: string;
    blur: number;
    shadow: string;
    contentBg: string;
    cardBg: string;
    cardHoverBg: string;
    isLight: boolean;
    text: string;
    textSecondary: string;
    textMuted: string;
  };
  onSearchModeChange?: (active: boolean) => void;
  onTokensChange?: (tokens: OmnibarToken[]) => void;
  activeAreaRef?: React.RefObject<HTMLElement | null>;
  isModalOpen?: boolean;
  searchbarRef?: React.RefObject<HTMLDivElement | null>;
  active?: boolean;
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function Omnibar({
  onChange,
  initialTokens,
  className,
  totalCount,
  glassStyle,
  onSearchModeChange,
  onTokensChange,
  activeAreaRef,
  isModalOpen,
  searchbarRef,
  active,
}: OmnibarProps) {
  const [tokens, setTokens] = useState<OmnibarToken[]>(initialTokens ?? []);
  const [inputValue, setInputValue] = useState("");
  const [selectedAutocomplete, setSelectedAutocomplete] = useState(0);
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // ---- Collapse panel when external search mode exits ----

  useEffect(() => {
    if (!active) setIsFocused(false);
  }, [active]);

  // ---- Notify parent of tokens ----

  useEffect(() => {
    onTokensChange?.(tokens);
  }, [tokens, onTokensChange]);

  // ---- Live filtering: include unparsed input text as a temp global query ----

  const compiled = useMemo(() => {
    const tempTokens = inputValue.trim()
      ? [...tokens, {
          type: "text-search" as const,
          id: "__live__",
          field: "global" as const,
          value: inputValue.trim(),
          exact: false,
          negated: false,
        }]
      : tokens;
    return compileTokens(tempTokens);
  }, [tokens, inputValue]);

  useEffect(() => {
    onChange(compiled);
  }, [compiled, onChange]);

  // ---- Tokens by section ----

  const tokensBySection = useMemo(() => {
    const display: OmnibarToken[] = [];
    const filter: OmnibarToken[] = [];
    const sort: OmnibarToken[] = [];
    for (const t of tokens) {
      if (t.type === "sort") sort.push(t);
      else if (t.type === "view-setting" || t.type === "display-elements") display.push(t);
      else filter.push(t);
    }
    return { display, filter, sort };
  }, [tokens]);

  // ---- Autocomplete suggestions by section ----

  const autocompleteBySection = useMemo(() => {
    if (!inputValue.trim()) return { display: [] as AutocompleteOption[], filter: [] as AutocompleteOption[], sort: [] as AutocompleteOption[] };
    return getAutocompleteSuggestionsBySection(inputValue.trim());
  }, [inputValue]);

  const flatAutocomplete = useMemo(() => {
    return [
      ...autocompleteBySection.display,
      ...autocompleteBySection.filter,
      ...autocompleteBySection.sort,
    ];
  }, [autocompleteBySection]);

  // Per-section selected index for highlighting
  const selectedBySection = useMemo(() => {
    let offset = 0;
    const result: { display: number; filter: number; sort: number } = { display: -1, filter: -1, sort: -1 };
    for (const section of ["display", "filter", "sort"] as const) {
      const items = autocompleteBySection[section];
      const localIdx = selectedAutocomplete - offset;
      if (localIdx >= 0 && localIdx < items.length) {
        result[section] = localIdx;
      }
      offset += items.length;
    }
    return result;
  }, [selectedAutocomplete, autocompleteBySection]);

  // Reset selected index when suggestions change
  useEffect(() => {
    setSelectedAutocomplete(0);
  }, [flatAutocomplete.length]);

  // ---- Parse handler (Enter on plain text) ----

  const handleParse = useCallback(() => {
    if (!inputValue.trim()) return;
    const result = parseInput(inputValue, tokens);
    setTokens(result.tokens);
    setInputValue(result.remainingText);
  }, [inputValue, tokens]);

  // ---- Autocomplete → pill (Enter/Tab on suggestion) ----

  const applySuggestionAsPill = useCallback((option: AutocompleteOption) => {
    const result = parseInput(option.insertText, tokens);
    setTokens(result.tokens);
    setInputValue(result.remainingText);
    inputRef.current?.focus();
  }, [tokens]);

  const handleAutocompleteKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (flatAutocomplete.length === 0) return false;

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setSelectedAutocomplete((i) => (i + 1) % flatAutocomplete.length);
        return true;
      case "ArrowUp":
        e.preventDefault();
        setSelectedAutocomplete((i) => (i - 1 + flatAutocomplete.length) % flatAutocomplete.length);
        return true;
      case "Tab":
      case "Enter":
        e.preventDefault();
        applySuggestionAsPill(flatAutocomplete[selectedAutocomplete]);
        return true;
    }
    return false;
  }, [flatAutocomplete, selectedAutocomplete, applySuggestionAsPill]);

  // ---- Input change handler ----

  const handleInputChange = useCallback((value: string) => {
    setInputValue(value);
  }, []);

  // ---- Token mutation handlers ----

  const handleUpdateToken = useCallback((updated: OmnibarToken) => {
    setTokens((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }, []);

  const handleRemoveToken = useCallback((id: string) => {
    setTokens((prev) => prev.filter((t) => t.id !== id));
    inputRef.current?.focus();
  }, []);

  // ---- Section DnD reorder ----

  const handleSectionReorder = useCallback(
    (section: string, activeId: string, overId: string) => {
      setTokens((prev) => {
        const sectionIndices = prev
          .map((t, i) => ({ token: t, index: i }))
          .filter(({ token }) => getTokenSection(token.type) === section);

        const activeIdx = sectionIndices.findIndex(({ token }) => token.id === activeId);
        const overIdx = sectionIndices.findIndex(({ token }) => token.id === overId);
        if (activeIdx < 0 || overIdx < 0) return prev;

        const fullIndices = sectionIndices.map(({ index }) => index);
        const newFullIndices = arrayMove(fullIndices, activeIdx, overIdx);

        const result = [...prev];
        for (let i = 0; i < fullIndices.length; i++) {
          result[newFullIndices[i]] = prev[fullIndices[i]];
        }
        return result;
      });
    },
    []
  );

  // ---- Focus / blur (expand / collapse) ----

  const handleFocus = useCallback(() => {
    setIsFocused(true);
    onSearchModeChange?.(true);
  }, [onSearchModeChange]);

  // ---- Click outside to collapse panel (does NOT exit search mode) ----

  useEffect(() => {
    if (!isFocused) return;
    const handleClick = (e: MouseEvent) => {
      if (isModalOpen) return;
      const target = e.target as Node;
      const insideOmnibar = containerRef.current?.contains(target);
      const insideActiveArea = activeAreaRef?.current?.contains(target);
      if (!insideOmnibar && !insideActiveArea) {
        setIsFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [isFocused, isModalOpen, activeAreaRef]);

  // ---- Render ----

  const pillSectionGlass = glassStyle
    ? {
        isLight: glassStyle.isLight,
        contentBg: glassStyle.contentBg,
        cardBg: glassStyle.cardBg,
        cardHoverBg: glassStyle.cardHoverBg,
        text: glassStyle.text,
        textSecondary: glassStyle.textSecondary,
        border: glassStyle.border,
      }
    : undefined;

  return (
    <div
      ref={containerRef}
      className="relative w-full">
      <div className={`mx-auto relative ${className ?? 'w-full'}`}>
        {/* Input row */}
        <div
          ref={(el) => {
            if (searchbarRef) (searchbarRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
          }}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border min-h-[46px] transition-[border-radius,box-shadow]"
          style={{
            background: glassStyle?.bg ?? "rgba(0,0,0,0.2)",
            borderColor: isFocused ? (glassStyle?.isLight ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.2)") : (glassStyle?.border ?? "rgba(255,255,255,0.1)"),
            backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
            WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
            boxShadow: glassStyle?.shadow,
            borderBottomLeftRadius: isFocused ? "0" : undefined,
            borderBottomRightRadius: isFocused ? "0" : undefined,
          }}
          onClick={() => inputRef.current?.focus()}
        >
          <SearchIcon className="w-4 h-4 shrink-0" style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.4)" }} />

          <OmnibarInput
            ref={inputRef}
            value={inputValue}
            onChange={handleInputChange}
            onParse={handleParse}
            onKeyDown={handleAutocompleteKeyDown}
            onFocus={handleFocus}
            glassStyle={
              glassStyle
                ? { isLight: glassStyle.isLight, text: glassStyle.text, textSecondary: glassStyle.textSecondary }
                : undefined
            }
          />

          {totalCount !== undefined && (
            <span className="text-[11px] shrink-0" style={{ color: glassStyle?.textMuted ?? "rgba(255,255,255,0.3)" }}>
              {totalCount} links
            </span>
          )}
        </div>

        {/* Expanded panel — absolute so it doesn't grow the header */}
        {isFocused && (
          <div
            className="absolute left-0 right-0 top-full border border-t-0 rounded-b-xl overflow-hidden pointer-events-none"
            style={{
              background: glassStyle?.bg ?? "rgba(0,0,0,0.2)",
              borderColor: glassStyle?.border ?? "rgba(255,255,255,0.1)",
              backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
              WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
              boxShadow: glassStyle?.shadow,
            }}
          >
            <div className="p-3 space-y-2.5 pointer-events-auto">
              {/* Top result preview */}
              {flatAutocomplete.length > 0 && (
                <div
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px]"
                  style={{
                    background: glassStyle?.isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)",
                    color: glassStyle?.text ?? "#e2e8f0",
                  }}
                >
                  <span className="font-medium">{flatAutocomplete[selectedAutocomplete].trigger}</span>
                  <span className="text-[11px]" style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.5)" }}>
                    {flatAutocomplete[selectedAutocomplete].description}
                  </span>
                </div>
              )}

              {/* Three sections */}
              {(["display", "filter", "sort"] as const).map((section) => (
                <OmnibarSection
                  key={section}
                  section={section}
                  tokens={tokensBySection[section]}
                  autocompleteOptions={autocompleteBySection[section]}
                  selectedAutocompleteIndex={selectedBySection[section]}
                  onAutocompleteSelect={applySuggestionAsPill}
                  onUpdate={handleUpdateToken}
                  onRemove={handleRemoveToken}
                  onReorder={handleSectionReorder}
                  glassStyle={pillSectionGlass}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
