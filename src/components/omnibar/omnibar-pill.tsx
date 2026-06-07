"use client";

import { useEffect, useRef, useState } from "react";
import type { OmnibarToken } from "@/types/omnibar";
import {
  findParamByKey,
  tokenToParam,
  paramToToken,
  type OmnibarParam,
  type OmnibarParamOption,
} from "@/lib/omnibar-parameters";
import { OmnibarValueDropdown } from "./omnibar-autocomplete";

type GlassStyle = {
  isLight: boolean;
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
  /** dynamic suggestions for text keys with suggest: "tags" | "domains" */
  dynamicSuggestions?: (param: OmnibarParam, query: string) => OmnibarParamOption[];
  /** for a freshly-inserted empty pill, the intended key before a value exists */
  pendingKey?: string;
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
}: OmnibarPillProps) {
  const kv = tokenToParam(token);
  const effectiveKey = kv?.key ?? pendingKey;
  const param = effectiveKey ? findParamByKey(effectiveKey) : undefined;
  const isLight = glassStyle?.isLight ?? false;
  const negated = "negated" in token ? token.negated : false;
  const border = categoryBorder(param?.category, negated, isLight);

  // ---- Edit state: delegate to a child that owns draft state from its initial
  // props (mounted only while editing → no setState-in-effect reseeding). ----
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
      />
    );
  }

  // ---- Settled (display) state ----
  const labelText = kv ? `${param?.label ?? kv.key}: ${kv.value}` : "";
  return (
    <span
      className={`text-[12px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 select-none ${border}`}
      style={{ background: glassStyle?.cardBg, color: glassStyle?.text ?? "inherit" }}
    >
      {token.type === "display-elements" && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onUpdate({ ...token, negated: !token.negated }); }}
          className="font-bold text-[11px] leading-none hover:opacity-80"
          aria-label={token.negated ? "Show elements" : "Hide elements"}
        >
          {token.negated ? "+" : "\u2212"}
        </button>
      )}
      {token.type === "sort" && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onUpdate({ ...token, direction: token.direction === "asc" ? "desc" : "asc" }); }}
          className="font-bold text-[15px] leading-none hover:opacity-80"
          aria-label="Toggle sort direction"
        >
          {token.direction === "asc" ? "^" : "\u25BE"}
        </button>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onStartEdit(token.id); }}
        className="truncate max-w-[200px] hover:opacity-80"
      >
        {labelText}
      </button>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onRemove(token.id); }}
        className="opacity-40 hover:opacity-100 leading-none ml-0.5"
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
}: PillEditorProps) {
  const [draft, setDraft] = useState(initialValue);
  const [valueSel, setValueSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus on mount only (DOM side-effect, not state sync).
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const baseOptions = param.options ?? [];
  const queryForSuggest = param.suggest && dynamicSuggestions ? dynamicSuggestions(param, draft) : [];
  const lastFragment = param.allowMultiple ? draft.split(",").pop()!.trim().toLowerCase() : draft.trim().toLowerCase();
  const filteredOptions = (param.suggest ? queryForSuggest : baseOptions).filter(
    (o) => o.value.toLowerCase().includes(lastFragment) || o.label.toLowerCase().includes(lastFragment)
  );

  const commit = (rawValue: string) => {
    const next = paramToToken(param, rawValue);
    if (next) {
      onUpdate({ ...next, id: token.id });
      onCommitEdit();
    } else {
      onRemove(token.id);
    }
  };

  const applyOption = (opt: OmnibarParamOption) => {
    if (param.allowMultiple) {
      const parts = draft.split(",").map((s) => s.trim()).filter(Boolean);
      parts[parts.length === 0 ? 0 : parts.length - 1] = opt.value;
      const joined = parts.join(", ");
      setDraft(joined + ", ");
      inputRef.current?.focus();
    } else {
      commit(opt.value);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filteredOptions.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setValueSel((i) =>
        e.key === "ArrowDown" ? (i + 1) % filteredOptions.length : (i - 1 + filteredOptions.length) % filteredOptions.length
      );
      return;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      if (filteredOptions.length > 0 && (param.restrict || lastFragment === "")) {
        applyOption(filteredOptions[valueSel]);
        if (!param.allowMultiple) return;
      }
      commit(draft);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      if (!initialValue) onRemove(token.id);
      else onCommitEdit();
    }
  };

  return (
    <span className={`relative text-[12px] font-semibold pl-2.5 pr-1 py-1 rounded-full border inline-flex items-center gap-1 ${border}`}
      style={{ background: glassStyle?.cardBg, color: glassStyle?.text ?? "inherit" }}>
      <span className="shrink-0">{param.label}:</span>
      <input
        ref={inputRef}
        value={draft}
        onChange={(e) => { setDraft(e.target.value); setValueSel(0); }}
        onKeyDown={handleKeyDown}
        onBlur={() => { if (draft.trim()) commit(draft); else onRemove(token.id); }}
        placeholder={param.placeholder}
        className="bg-transparent outline-none border-none text-[12px] min-w-[60px] w-[80px]"
        style={{ color: glassStyle?.text ?? "inherit" }}
      />
      {filteredOptions.length > 0 && (
        <OmnibarValueDropdown
          options={filteredOptions}
          selectedIndex={valueSel}
          onSelect={applyOption}
          onHover={setValueSel}
          glassStyle={glassStyle ? { ...glassStyle } : undefined}
        />
      )}
    </span>
  );
}
