"use client";

import { useState } from "react";
import { CompassIcon, LinkIcon, TagIcon, GridIcon, AnchorIcon } from "./icons";

const navItems = [
  { icon: CompassIcon, label: "Discover", href: "/", active: true },
  { icon: LinkIcon, label: "All Links", href: "/", active: false },
  { icon: TagIcon, label: "Facets", href: "/", active: false },
  { icon: GridIcon, label: "Collections", href: "/", active: false },
];

export function Sidebar() {
  const [activeIdx, setActiveIdx] = useState(0);

  return (
    <aside className="w-[220px] min-h-screen flex flex-col border-r shrink-0"
      style={{
        background: "var(--sb-bg-surface)",
        borderColor: "var(--sb-border-subtle)",
      }}
    >
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-5 h-14 shrink-0">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center"
          style={{ background: "var(--sb-accent-subtle)" }}
        >
          <AnchorIcon className="w-4 h-4 text-[var(--sb-accent)]" />
        </div>
        <span className="text-[15px] font-semibold tracking-tight"
          style={{ fontFamily: "var(--font-display)", fontSize: "20px", letterSpacing: "-0.01em" }}
        >
          Starboard
        </span>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 pt-2">
        <div className="space-y-0.5">
          {navItems.map((item, i) => (
            <button
              key={item.label}
              onClick={() => setActiveIdx(i)}
              className="w-full flex items-center gap-2.5 px-2.5 py-[7px] rounded-lg text-[13px] font-medium transition-all duration-150"
              style={{
                background: activeIdx === i ? "var(--sb-bg-hover)" : "transparent",
                color: activeIdx === i ? "var(--sb-text-primary)" : "var(--sb-text-secondary)",
              }}
              onMouseEnter={(e) => {
                if (activeIdx !== i) e.currentTarget.style.background = "var(--sb-bg-raised)";
              }}
              onMouseLeave={(e) => {
                if (activeIdx !== i) e.currentTarget.style.background = "transparent";
              }}
            >
              <item.icon className="w-[18px] h-[18px]" />
              {item.label}
            </button>
          ))}
        </div>

        {/* Collections section placeholder */}
        <div className="mt-8 px-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-widest mb-2"
            style={{ color: "var(--sb-text-tertiary)" }}
          >
            Collections
          </p>
          <p className="text-[12px]" style={{ color: "var(--sb-text-tertiary)" }}>
            No collections yet
          </p>
        </div>
      </nav>

      {/* Footer */}
      <div className="px-5 py-4 border-t" style={{ borderColor: "var(--sb-border-subtle)" }}>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold"
            style={{ background: "var(--sb-teal-muted)", color: "var(--sb-teal)" }}
          >
            C
          </div>
          <span className="text-[12px] font-medium" style={{ color: "var(--sb-text-secondary)" }}>
            dev-user
          </span>
        </div>
      </div>
    </aside>
  );
}
