"use client";

import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import {
  DndContext,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";

import type { OmnibarToken } from "@/types/omnibar";
import type { FilterRules, DisplaySettings } from "@/types/index";
import { parseInput } from "@/lib/omnibar-parser";
import { compileTokens } from "@/lib/omnibar-compiler";
import { SearchIcon } from "@/components/icons";
import { OmnibarPill } from "./omnibar-pill";
import { OmnibarInput } from "./omnibar-input";
import { OmnibarAutocomplete, type AutocompleteOption, getAutocompleteSuggestions } from "./omnibar-autocomplete";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type OmnibarProps = {
  onChange: (result: { filters: FilterRules; display: DisplaySettings }) => void;
  initialTokens?: OmnibarToken[];
  className?: string;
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
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function Omnibar({
  onChange,
  initialTokens,
  className,
  glassStyle,
  onSearchModeChange,
}: OmnibarProps) {
  const [tokens, setTokens] = useState<OmnibarToken[]>(initialTokens ?? []);
  const [inputValue, setInputValue] = useState("");
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [selectedAutocomplete, setSelectedAutocomplete] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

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

  // ---- Search mode detection ----

  useEffect(() => {
    onSearchModeChange?.(tokens.length > 0 || inputValue.length > 0);
  }, [tokens, inputValue, onSearchModeChange]);

  // ---- Autocomplete suggestions ----

  const autocompleteOptions = useMemo(() => {
    if (!inputValue.trim()) return [];
    const currentWord = inputValue.trim().split(/\s+/).pop() ?? "";
    return getAutocompleteSuggestions(currentWord);
  }, [inputValue]);

  // Reset selected index when suggestions change
  useEffect(() => {
    setSelectedAutocomplete(0);
  }, [autocompleteOptions.length]);

  // ---- Parse handler (Enter) ----

  const handleParse = useCallback(() => {
    if (!inputValue.trim()) return;
    const result = parseInput(inputValue, tokens);
    setTokens(result.tokens);
    setInputValue(result.remainingText);
  }, [inputValue, tokens]);

  // ---- Autocomplete selection (insert the suggestion text) ----

  const applyAutocomplete = useCallback((option: AutocompleteOption) => {
    // Match trigger words against the end of the input, preserving earlier text.
    // First find which trigger word matches the last input word, then walk back.
    const inputWords = inputValue.trim().split(/\s+/);
    const triggerWords = option.trigger.trim().split(/\s+/);

    const lastInput = inputWords[inputWords.length - 1]?.toLowerCase() ?? "";
    const matchIdx = triggerWords.findIndex(
      (tw) => tw.toLowerCase() === lastInput
          || tw.toLowerCase().startsWith(lastInput)
          || lastInput.startsWith(tw.toLowerCase()),
    );
    if (matchIdx < 0) {
      // No match — just append the full trigger
      setInputValue(inputValue.trim() + " " + option.trigger + " ");
      setShowAutocomplete(false);
      inputRef.current?.focus();
      return;
    }

    // Walk backwards from matchIdx through the input
    let ii = inputWords.length - 2; // one before the matched last word
    let ti = matchIdx - 1;
    while (ti >= 0 && ii >= 0) {
      const tw = triggerWords[ti].toLowerCase();
      const iw = inputWords[ii].toLowerCase();
      if (tw === iw || tw.startsWith(iw) || iw.startsWith(tw)) {
        ti--;
        ii--;
      } else {
        break;
      }
    }

    const before = inputWords.slice(0, ii + 1);
    const result = [...before, ...triggerWords].join(" ");
    setInputValue(result + " ");
    setShowAutocomplete(false);
    inputRef.current?.focus();
  }, [inputValue]);

  // ---- Autocomplete + parse for Tab (must be synchronous — apply + parse before next render) ----

  const applyAutocompleteAndParse = useCallback((option: AutocompleteOption) => {
    // Use the insertText directly as the input to parse —
    // any other typed words before the current word get parsed here too,
    // and the user can always re-type them. This avoids multi‑word triggers
    // colliding with what the user already typed.
    setShowAutocomplete(false);

    const result = parseInput(option.insertText, tokens);
    setTokens(result.tokens);
    setInputValue(result.remainingText);

    inputRef.current?.focus();
  }, [tokens]);

  const handleAutocompleteKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (!showAutocomplete || autocompleteOptions.length === 0) return false;

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setSelectedAutocomplete((i) => (i + 1) % autocompleteOptions.length);
        return true;
      case "ArrowUp":
        e.preventDefault();
        setSelectedAutocomplete((i) => (i - 1 + autocompleteOptions.length) % autocompleteOptions.length);
        return true;
      case "Tab":
        e.preventDefault();
        applyAutocompleteAndParse(autocompleteOptions[selectedAutocomplete]);
        return true;
      case "Enter":
        e.preventDefault();
        applyAutocomplete(autocompleteOptions[selectedAutocomplete]);
        return true;
      case "Escape":
        e.preventDefault();
        setShowAutocomplete(false);
        return true;
    }
    return false;
  }, [showAutocomplete, autocompleteOptions, selectedAutocomplete, applyAutocomplete, applyAutocompleteAndParse]);

  // ---- Input change handler ----

  const handleInputChange = useCallback((value: string) => {
    setInputValue(value);
    setShowAutocomplete(value.trim().length > 0);
  }, []);

  // ---- Token mutation handlers ----

  const handleUpdateToken = useCallback((updated: OmnibarToken) => {
    setTokens((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }, []);

  const handleRemoveToken = useCallback((id: string) => {
    setTokens((prev) => prev.filter((t) => t.id !== id));
    setFocusedIndex(null);
    inputRef.current?.focus();
  }, []);

  // ---- DnD reorder ----

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setTokens((prev) => {
        const oldIndex = prev.findIndex((t) => t.id === active.id);
        const newIndex = prev.findIndex((t) => t.id === over.id);
        return arrayMove(prev, oldIndex, newIndex);
      });
    }
  }, []);

  // ---- Keyboard navigation between pills ----

  useEffect(() => {
    if (focusedIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          setFocusedIndex((i) => i !== null && i > 0 ? i - 1 : i);
          break;
        case "ArrowRight":
          e.preventDefault();
          setFocusedIndex((i) => {
            if (i === null) return null;
            if (i < tokens.length - 1) return i + 1;
            inputRef.current?.focus();
            return null;
          });
          break;
        case "Backspace":
        case "Delete":
          e.preventDefault();
          if (focusedIndex < tokens.length) {
            handleRemoveToken(tokens[focusedIndex].id);
          }
          break;
        case "Escape":
          setFocusedIndex(null);
          inputRef.current?.focus();
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [focusedIndex, tokens, handleRemoveToken]);

  // ---- Dismiss autocomplete on click outside ----

  useEffect(() => {
    if (!showAutocomplete) return;
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowAutocomplete(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [showAutocomplete]);

  // ---- Render ----

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-xl border min-h-[42px] ${className ?? ""}`}
        style={{
          background: glassStyle?.bg ?? "rgba(0,0,0,0.2)",
          borderColor: glassStyle?.border ?? "rgba(255,255,255,0.1)",
          backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
          WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
          boxShadow: glassStyle?.shadow,
        }}
        onClick={() => inputRef.current?.focus()}
      >
        <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext
            items={tokens.map((t) => t.id)}
            strategy={horizontalListSortingStrategy}
          >
            {tokens.map((token, i) => (
              <OmnibarPill
                key={token.id}
                token={token}
                onUpdate={handleUpdateToken}
                onRemove={handleRemoveToken}
                isFocused={focusedIndex === i}
                onFocus={() => setFocusedIndex(i)}
                glassStyle={
                  glassStyle
                    ? {
                        isLight: glassStyle.isLight,
                        contentBg: glassStyle.contentBg,
                        cardBg: glassStyle.cardBg,
                        cardHoverBg: glassStyle.cardHoverBg,
                        text: glassStyle.text,
                        textSecondary: glassStyle.textSecondary,
                        border: glassStyle.border,
                      }
                    : undefined
                }
              />
            ))}
          </SortableContext>
        </DndContext>
        <div className="flex items-center gap-1">
          <SearchIcon className="w-3.5 h-3.5 shrink-0" style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.4)" }} />
        </div>
        <OmnibarInput
          ref={inputRef}
          value={inputValue}
          onChange={handleInputChange}
          onParse={handleParse}
          onKeyDown={handleAutocompleteKeyDown}
          onFocusLastPill={() => {
            if (tokens.length > 0) setFocusedIndex(tokens.length - 1);
          }}
          glassStyle={
            glassStyle
              ? {
                  isLight: glassStyle.isLight,
                  text: glassStyle.text,
                  textSecondary: glassStyle.textSecondary,
                }
              : undefined
          }
        />
      </div>

      {showAutocomplete && autocompleteOptions.length > 0 && (
        <OmnibarAutocomplete
          options={autocompleteOptions}
          selectedIndex={selectedAutocomplete}
          onSelect={applyAutocomplete}
          onHover={setSelectedAutocomplete}
          glassStyle={glassStyle}
        />
      )}
    </div>
  );
}
