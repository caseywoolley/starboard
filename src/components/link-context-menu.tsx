"use client";

import { useEffect, useRef } from "react";
import type { GlassTheme } from "@/lib/glass-theme";

type LinkContextMenuProps = {
  x: number;
  y: number;
  linkId: string;
  linkUrl: string;
  glass: GlassTheme;
  onEdit: (linkId: string) => void;
  onClose: () => void;
};

export function LinkContextMenu({
  x,
  y,
  linkId,
  linkUrl,
  glass,
  onEdit,
  onClose,
}: LinkContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const handleScroll = () => onClose();

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("scroll", handleScroll, true);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("scroll", handleScroll, true);
    };
  }, [onClose]);

  const menuWidth = 180;
  const menuHeight = 38 * 4 + 1;
  const adjustedX = Math.min(x, window.innerWidth - menuWidth - 8);
  const adjustedY = Math.min(y, window.innerHeight - menuHeight - 8);

  const handleEdit = () => {
    onEdit(linkId);
    onClose();
  };

  const handleOpenTab = () => {
    window.open(linkUrl, "_blank");
    onClose();
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(linkUrl);
    onClose();
  };

  return (
    <div
      ref={menuRef}
      className="fixed z-50 rounded-lg overflow-hidden py-1"
      style={{
        left: adjustedX,
        top: adjustedY,
        width: menuWidth,
        background: glass.panelBg,
        border: `1px solid ${glass.panelBorder}`,
        boxShadow: `0 8px 24px rgba(0,0,0,${glass.shadowValue * 0.4})`,
      }}
    >
      <MenuItem label="Edit" glass={glass} onClick={handleEdit} />
      <MenuItem label="Open in new tab" glass={glass} onClick={handleOpenTab} />
      <MenuItem label="Copy URL" glass={glass} onClick={handleCopyUrl} />
      <div style={{ height: 1, background: glass.dividerColor, margin: "3px 0" }} />
      <MenuItem
        label="Delete"
        glass={glass}
        onClick={() => {
          if (window.confirm("Delete this link?")) {
            onClose();
          }
        }}
        danger
      />
    </div>
  );
}

function MenuItem({
  label,
  glass,
  onClick,
  danger,
}: {
  label: string;
  glass: GlassTheme;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full text-left px-3 py-2 text-[12px] transition-colors"
      style={{ color: danger ? "#ef4444" : glass.panelText }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = glass.hoverBg;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "transparent";
      }}
    >
      {label}
    </button>
  );
}
