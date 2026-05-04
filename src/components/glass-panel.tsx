"use client";

import type { ReactNode, HTMLAttributes } from "react";

type GlassPanelProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  as?: "div" | "header" | "aside" | "section" | "nav";
};

export function GlassPanel({
  children,
  as: Tag = "div",
  className = "",
  ...rest
}: GlassPanelProps) {
  return (
    <Tag className={`glass-panel ${className}`} {...rest}>
      <div className="glass-backdrop" aria-hidden="true" />
      <div className="glass-tint" aria-hidden="true" />
      <div className="glass-content">{children}</div>
    </Tag>
  );
}
