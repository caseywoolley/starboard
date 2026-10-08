"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { OmnibarToken } from "@/types/omnibar";
import {
  findParamByKey,
  tokenToParam,
  paramToToken,
  type OmnibarParam,
  type OmnibarParamOption,
} from "@/lib/omnibar-parameters";
import { OmnibarKeyDropdown } from "./omnibar-autocomplete";

type GlassStyle = {
  isLight: boolean;
  bg: string;
  contentBg: string;
  cardBg: string;
  cardHoverBg: string;
  text: string;
  textSecondary: string;
  border: string;
};

type OmnibarPillProps = {
  token: OmnibarToken;
  editing: boolean;
  onUpdate: (updated: OmnibarToken) => void;
  onRemove: (id: string) => void;
  onStartEdit: (id: string) => void;
  onCommitEdit: () => void;
  glassStyle?: GlassStyle;
  dynamicSuggestions?: (param: OmnibarParam, query: string) => OmnibarParamOption[];
  pendingKey?: string;
  dropdownPortalRef?: React.RefObject<HTMLDivElement | null>;
};

function categoryBorder(category: OmnibarParam["category"] | undefined, negated: boolean, isLight: boolean): string {
  if (negated) return isLight ? "border-red-500/70" : "border-red-400/60";
  switch (category) {
    case "display": return isLight ? "border-purple-500/70" : "border-purple-400/60";
    case "sort":    return isLight ? "border-blue-500/70" : "border-blue-400/60";
    default:        return isLight ? "border-emerald-500/70" : "border-emerald-400/60";
  }
}

export function OmnibarPill({
  token,
  editing,
  onUpdate,
  onRemove,
  onStartEdit,
  onCommitEdit,
  glassStyle,
  dynamicSuggestions,
  pendingKey,
  dropdownPortalRef,
}: OmnibarPillProps) {
  const kv = tokenToParam(token);
  const effectiveKey = kv?.key ?? pendingKey;
  const param = effectiveKey ? findParamByKey(effectiveKey) : undefined;
  const isLight = glassStyle?.isLight ?? false;
  const negated = "negated" in token ? token.negated : false;
  const border = categoryBorder(param?.category, negated, isLight);

  if (editing && param) {
    return (
      <PillEditor
        key={token.id}
        token={token}
        param={param}
        initialValue={kv?.value ?? ""}
        border={border}
        glassStyle={glassStyle}
        dynamicSuggestions={dynamicSuggestions}
        onUpdate={onUpdate}
        onRemove={onRemove}
        onCommitEdit={onCommitEdit}
        dropdownPortalRef={dropdownPortalRef}
      />
    );
  }

  const labelText = kv
    ? `${param?.label ?? kv.key}: ${kv.value}`
    : token.type === "text-search" ? `“${token.value}”` : "";
  return (
    <span
      className={`text-[12px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 select-none ${border}`}
      style={{ background: glassStyle?.cardBg, color: glassStyle?.text ?? "inherit" }}
    >
      {token.type === "display-elements" && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onUpdate({ ...token, negated: !token.negated }); }}
          className="font-bold text-[11px] leading-none hover:opacity-80 cursor-pointer"
          aria-label={token.negated ? "Show elements" : "Hide elements"}
        >
          {token.negated ? "+" : "\u2212"}
        </button>
      )}
      {token.type === "sort" && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onUpdate({ ...token, direction: token.direction === "asc" ? "desc" : "asc" }); }}
          className="font-bold text-[15px] leading-none hover:opacity-80 cursor-pointer"
          aria-label="Toggle sort direction"
        >
          {token.direction === "asc" ? "^" : "\u25BE"}
        </button>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onStartEdit(token.id); }}
        className="truncate max-w-[200px] hover:opacity-80 cursor-[inherit]"
      >
        {labelText}
      </button>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onRemove(token.id); }}
        className="opacity-40 hover:opacity-100 leading-none ml-0.5 cursor-pointer"
        aria-label="Remove"
      >
        &times;
      </button>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Edit-state child component
// ---------------------------------------------------------------------------

type PillEditorProps = {
  token: OmnibarToken;
  param: OmnibarParam;
  initialValue: string;
  border: string;
  glassStyle?: GlassStyle;
  dynamicSuggestions?: (param: OmnibarParam, query: string) => OmnibarParamOption[];
  onUpdate: (updated: OmnibarToken) => void;
  onRemove: (id: string) => void;
  onCommitEdit: () => void;
  dropdownPortalRef?: React.RefObject<HTMLDivElement | null>;
};

function PillEditor({
  token,
  param,
  initialValue,
  border,
  glassStyle,
  dynamicSuggestions,
  onUpdate,
  onRemove,
  onCommitEdit,
  dropdownPortalRef,
}: PillEditorProps) {
  const [draft, setDraft] = useState(initialValue);
  const [valueSel, setValueSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const committedRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const baseOptions = param.options ?? [];
  const lastFragment = param.allowMultiple ? draft.split(",").pop()!.trim().toLowerCase() : draft.trim().toLowerCase();
  const queryForSuggest = param.suggest && dynamicSuggestions ? dynamicSuggestions(param, lastFragment) : [];
  const filteredOptions = (param.suggest ? queryForSuggest : baseOptions)
    .filter((o) => o.value.toLowerCase().includes(lastFragment) || o.label.toLowerCase().includes(lastFragment))
    .sort((a, b) => {
      const aStarts = a.value.toLowerCase().startsWith(lastFragment) ? 0 : 1;
      const bStarts = b.value.toLowerCase().startsWith(lastFragment) ? 0 : 1;
      return aStarts - bStarts;
    });

  // onFail controls what happens when the typed text has no valid result and
  // no top suggestion to fall back to:
  //  - "clear": wipe the invalid second-half text and keep editing (default)
  //  - "remove": drop the pill entirely (used on blur, when editing is over)
  const commit = (rawValue: string, onFail: "clear" | "remove" = "clear", allowTopFallback = true) => {
    const next = paramToToken(param, rawValue);
    if (next) {
      // Committing moves focus back to the main input; the blur that follows must not undo this.
      committedRef.current = true;
      onUpdate({ ...next, id: token.id });
      onCommitEdit();
      return;
    }
    // Typed text didn't map to a valid value. If there's a top suggestion,
    // auto-fill the second half of the pill with it.
    if (allowTopFallback && filteredOptions.length > 0) {
      commit(filteredOptions[0].value, onFail, false);
      return;
    }
    if (onFail === "remove") {
      onRemove(token.id);
      return;
    }
    // No results at all: clear the invalid value from the second half of the
    // pill (keep editing) rather than destroying the pill.
    setDraft("");
    setValueSel(0);
    inputRef.current?.focus();
  };

  /** The draft with its last fragment replaced by `opt` (the whole value for single-value keys). */
  const withOption = (opt: OmnibarParamOption) => {
    if (!param.allowMultiple) return opt.value;
    const parts = draft.split(",").map((s) => s.trim());
    parts[parts.length - 1] = opt.value;
    return parts.filter(Boolean).join(", ");
  };

  const applyOption = (opt: OmnibarParamOption) => {
    if (param.allowMultiple) {
      const parts = draft.split(",").map((s) => s.trim()).filter(Boolean);
      parts[parts.length === 0 ? 0 : parts.length - 1] = opt.value;
      const joined = parts.join(", ");
      setDraft(joined + ", ");
      setValueSel(0);
      inputRef.current?.focus();
    } else {
      commit(opt.value);
    }
  };

  const topOption = filteredOptions.length > 0 ? filteredOptions[0].value : "";
  const ghostSuffix = (() => {
    if (!topOption || filteredOptions.length === 0) return "";
    const fragment = param.allowMultiple ? draft.split(",").pop()!.trim().toLowerCase() : draft.trim().toLowerCase();
    if (!fragment) return "";
    if (topOption.toLowerCase().startsWith(fragment) && topOption.length > fragment.length) {
      return topOption.slice(fragment.length);
    }
    return "";
  })();

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filteredOptions.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setValueSel((i) =>
        e.key === "ArrowDown" ? (i + 1) % filteredOptions.length : (i - 1 + filteredOptions.length) % filteredOptions.length
      );
      return;
    }
    const highlighted = filteredOptions[Math.min(valueSel, filteredOptions.length - 1)];
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      commit(highlighted ? withOption(highlighted) : draft);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      commit(highlighted && (param.restrict || lastFragment === "") ? withOption(highlighted) : draft);
      return;
    }
    if (e.key === "Backspace" && draft === "") {
      e.preventDefault();
      onRemove(token.id);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      if (!initialValue) onRemove(token.id);
      else onCommitEdit();
    }
  };

  return (
    <>
      <span className={`relative text-[12px] font-semibold pl-2.5 pr-1 py-1 rounded-full border inline-flex items-center gap-1 ${border}`}
        style={{ background: glassStyle?.cardBg, color: glassStyle?.text ?? "inherit" }}>
        <span className="shrink-0">{param.label}:</span>
        <div className="relative">
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => { setDraft(e.target.value); setValueSel(0); }}
            onKeyDown={handleKeyDown}
            onBlur={() => {
              if (committedRef.current) return;
              if (draft.trim()) commit(draft, "remove"); else onRemove(token.id);
            }}
            placeholder={param.placeholder}
            className="omnibar-pill-input bg-transparent outline-none border-none text-[12px] min-w-[60px] p-0 relative z-10"
            style={{ color: glassStyle?.text ?? "inherit", caretColor: glassStyle?.text ?? "inherit", width: `${Math.max(draft.length || param.placeholder.length, 6)}ch` }}
          />
          {ghostSuffix && (
            <span
              className="absolute top-0 text-[12px] pointer-events-none whitespace-nowrap z-0"
              style={{ left: `${draft.length}ch`, opacity: 0.3, color: glassStyle?.text ?? "inherit" }}
            >
              {ghostSuffix}
            </span>
          )}
        </div>
      </span>
      {dropdownPortalRef?.current && filteredOptions.length > 0 && createPortal(
        <OmnibarKeyDropdown
          options={filteredOptions}
          selectedIndex={valueSel}
          onSelect={applyOption}
          onHover={setValueSel}
          glassStyle={glassStyle ? { ...glassStyle } : undefined}
        />,
        dropdownPortalRef.current
      )}
    </>
  );
}
