"use client";

import React from "react";

type OmnibarInputProps = {
  value: string;
  onChange: (value: string) => void;
  onParse: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => boolean;
  onFocus?: () => void;
  /** Whether the key-suggestion list is showing. */
  expanded?: boolean;
  glassStyle?: {
    isLight: boolean;
    text: string;
    textSecondary: string;
  };
};

export const OmnibarInput = React.forwardRef<
  HTMLInputElement,
  OmnibarInputProps
>(function OmnibarInput(
  { value, onChange, onParse, onKeyDown, onFocus, expanded, glassStyle },
  ref,
) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (onKeyDown && onKeyDown(e)) return;

    switch (e.key) {
      case "Enter":
        e.preventDefault();
        onParse();
        break;
      case "Tab":
        e.preventDefault();
        onParse();
        break;
      case "Escape":
        e.currentTarget.blur();
        break;
    }
  };

  return (
    <input
      ref={ref}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      onFocus={onFocus}
      placeholder="Search or filter links…"
      aria-label="Search or filter links"
      aria-keyshortcuts="/ Control+K Meta+K"
      role="combobox"
      aria-expanded={!!expanded}
      aria-autocomplete="list"
      autoComplete="off"
      spellCheck={false}
      data-omnibar-input
      className="omnibar-pill-input bg-transparent outline-none border-none text-[13px] min-w-[180px] flex-1"
      style={{
        color: glassStyle?.text ?? "inherit",
        ["--placeholder-color" as string]: glassStyle?.textSecondary,
      }}
    />
  );
});
