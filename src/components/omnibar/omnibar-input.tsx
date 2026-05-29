"use client";

import React from "react";

type OmnibarInputProps = {
  value: string;
  onChange: (value: string) => void;
  onParse: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => boolean;
  onFocusLastPill: () => void;
  onBlur?: () => void;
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
  { value, onChange, onParse, onKeyDown, onFocusLastPill, onBlur, glassStyle },
  ref,
) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Let the parent (autocomplete) handle the key first. If it returns true, stop.
    if (onKeyDown && onKeyDown(e)) return;

    switch (e.key) {
      case "Enter":
        e.preventDefault();
        onParse();
        break;
      case "Tab":
        // Tab is only used for parsing if autocomplete didn't consume it
        e.preventDefault();
        onParse();
        break;
      case "Backspace":
        if (value === "") onFocusLastPill();
        break;
      case "ArrowLeft":
        if (e.currentTarget.selectionStart === 0) onFocusLastPill();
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
      onBlur={onBlur}
      placeholder="Search or filter..."
      className="bg-transparent outline-none border-none text-[13px] min-w-[180px] flex-1"
      style={{
        color: glassStyle?.text ?? "inherit",
        ["--placeholder-color" as string]: glassStyle?.textSecondary,
      }}
    />
  );
});
