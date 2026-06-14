"use client";

import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  useSortable,
  arrayMove,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import type { OmnibarToken } from "@/types/omnibar";
import type { DragEndEvent } from "@dnd-kit/core";
import type { FilterRules, DisplaySettings } from "@/types/index";
import { compileTokens } from "@/lib/omnibar-compiler";
import { parseInput } from "@/lib/omnibar-parser";
import {
  getKeySuggestions,
  type OmnibarParam,
  type OmnibarParamOption,
} from "@/lib/omnibar-parameters";
import { SearchIcon } from "@/components/icons";
import { OmnibarInput } from "./omnibar-input";
import { OmnibarPill } from "./omnibar-pill";
import { OmnibarKeyDropdown } from "./omnibar-autocomplete";
import type { GlassTheme } from "@/lib/glass-theme";

type OmnibarProps = {
  onChange: (result: { filters: FilterRules; display: DisplaySettings }) => void;
  initialTokens?: OmnibarToken[];
  className?: string;
  totalCount?: number;
  glassStyle?: GlassTheme;
  onSearchModeChange?: (active: boolean) => void;
  onTokensChange?: (tokens: OmnibarToken[]) => void;
  activeAreaRef?: React.RefObject<HTMLElement | null>;
  isModalOpen?: boolean;
  searchbarRef?: React.RefObject<HTMLDivElement | null>;
  active?: boolean;
  /** dynamic value suggestions for text keys (tags/domains) */
  dynamicSuggestions?: (param: OmnibarParam, query: string) => OmnibarParamOption[];
};

function SortablePill({ token, editing, ...props }: {
  token: OmnibarToken;
  editing: boolean;
  onUpdate: (updated: OmnibarToken) => void;
  onRemove: (id: string) => void;
  onStartEdit: (id: string) => void;
  onCommitEdit: () => void;
  glassStyle?: { isLight: boolean; bg: string; contentBg: string; cardBg: string; cardHoverBg: string; text: string; textSecondary: string; border: string; };
  dynamicSuggestions?: (param: OmnibarParam, query: string) => OmnibarParamOption[];
  pendingKey?: string;
  dropdownPortalRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: token.id,
    disabled: editing,
  });
  return (
    <div
      ref={setNodeRef}
      className="inline-flex"
      style={{
        // Translate only (no sortable scale distortion); lift the active pill
        // with a slight scale + shadow instead of fading it to a ghost.
        transform: CSS.Translate.toString(transform),
        transition: isDragging ? "none" : transition,
        opacity: editing ? 0.5 : 1,
        zIndex: isDragging ? 30 : undefined,
        position: "relative",
        scale: isDragging ? "1.05" : undefined,
        boxShadow: isDragging ? "0 8px 24px rgba(0,0,0,0.35)" : undefined,
        borderRadius: 9999,
        cursor: editing ? "text" : isDragging ? "grabbing" : "grab",
        touchAction: "none",
      }}
      {...attributes}
      {...listeners}
    >
      <OmnibarPill token={token} editing={editing} {...props} />
    </div>
  );
}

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
  dynamicSuggestions,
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

  useEffect(() => { if (!active) setIsFocused(false); }, [active]);
  useEffect(() => { onTokensChange?.(tokens); }, [tokens, onTokensChange]);

  // Live filtering: unparsed input text is a temp global query token
  const compiled = useMemo(() => {
    const tempTokens = inputValue.trim()
      ? [...tokens, {
          type: "text-search" as const, id: "__live__", field: "global" as const,
          value: inputValue.trim(), exact: false, negated: false,
        }]
      : tokens;
    return compileTokens(tempTokens);
  }, [tokens, inputValue]);

  useEffect(() => { onChange(compiled); }, [compiled, onChange]);

  // Key suggestions — only show when the user is actively typing a query.
  // An empty input (e.g. after all pills are completed) yields no live
  // suggestions, so the dropdown stays closed.
  const keySuggestions = useMemo(
    () => (isFocused && inputValue.trim() ? getKeySuggestions(inputValue) : []),
    [isFocused, inputValue]
  );
  useEffect(() => { setKeySel(0); }, [keySuggestions.length]);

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

  const handleInputChange = useCallback((value: string) => setInputValue(value), []);

  // Enter on plain input: key:value shorthand or free text -> token
  const handleParse = useCallback(() => {
    if (!inputValue.trim()) return;
    const result = parseInput(inputValue, tokens);
    setTokens(result.tokens);
    setInputValue(result.remainingText);
  }, [inputValue, tokens]);

  const handleKeyDropdownKeys = useCallback((e: React.KeyboardEvent): boolean => {
    // Backspace-to-edit must work whether or not the suggestion dropdown is
    // open: when the input is empty, focus the last pill for editing.
    if (e.key === "Backspace" && inputValue === "" && tokens.length > 0) {
      e.preventDefault();
      setEditingId(tokens[tokens.length - 1].id);
      return true;
    }
    if (keySuggestions.length === 0) return false;
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); setKeySel((i) => (i + 1) % keySuggestions.length); return true;
      case "ArrowUp": e.preventDefault(); setKeySel((i) => (i - 1 + keySuggestions.length) % keySuggestions.length); return true;
      case "Tab": e.preventDefault(); insertKey(keySuggestions[0]); return true;
      case "Enter":
        // Enter selects a key ONLY if the input does not look like free text / shorthand.
        if (!inputValue.includes(":") && inputValue.trim() && keySuggestions.length > 0) {
          e.preventDefault(); insertKey(keySuggestions[0]); return true;
        }
        return false;
    }
    return false;
  }, [keySuggestions, keySel, inputValue, tokens, insertKey]);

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

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setTokens((prev) => {
        const oldIndex = prev.findIndex((t) => t.id === active.id);
        const newIndex = prev.findIndex((t) => t.id === over.id);
        if (oldIndex === -1 || newIndex === -1) return prev;
        return arrayMove(prev, oldIndex, newIndex);
      });
    }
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
      if (!insideOmnibar && !insideActiveArea) setIsFocused(false);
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
        (containerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
        if (searchbarRef) (searchbarRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
      }}
      className="relative w-full">
      <div className={`mx-auto relative ${className ?? "w-full"}`}>
        <div className={`flex items-center flex-wrap gap-2 px-4 py-2.5 min-h-[46px] border rounded-t-xl ${
            isFocused && keySuggestions.length > 0 ? "border-b-0" : "rounded-xl"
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

          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={tokens.map((t) => t.id)} strategy={horizontalListSortingStrategy}>
              {tokens.map((token) => (
                <SortablePill
                  key={token.id}
                  token={token}
                  editing={editingId === token.id}
                  onUpdate={handleUpdateToken}
                  onRemove={handleRemoveToken}
                  onStartEdit={handleStartEdit}
                  onCommitEdit={handleCommitEdit}
                  glassStyle={pillGlass}
                  dynamicSuggestions={dynamicSuggestions}
                  pendingKey={pendingKey[token.id]}
                  dropdownPortalRef={dropdownPortalRef}
                />
              ))}
            </SortableContext>
          </DndContext>

          <div className="flex-1 min-w-[180px]">
            <OmnibarInput
              ref={inputRef}
              value={inputValue}
              onChange={handleInputChange}
              onParse={handleParse}
              onKeyDown={handleKeyDropdownKeys}
              onFocus={handleFocus}
              glassStyle={glassStyle ? { isLight: glassStyle.isLight, text: glassStyle.text, textSecondary: glassStyle.textSecondary } : undefined}
            />
          </div>

          {totalCount !== undefined && (
            <span className="text-[11px] shrink-0" style={{ color: glassStyle?.textMuted ?? "rgba(255,255,255,0.3)" }}>
              {totalCount} links
            </span>
          )}
        </div>
        <div ref={dropdownPortalRef} />
        {isFocused && keySuggestions.length > 0 && !editingId && (
          <OmnibarKeyDropdown
            options={keySuggestions}
            selectedIndex={keySel}
            onSelect={insertKey}
            onHover={setKeySel}
            glassStyle={pillGlass ? { ...pillGlass, blur: glassStyle?.blur, shadow: glassStyle?.cardShadow } : undefined}
          />
        )}
      </div>
    </div>
  );
}
