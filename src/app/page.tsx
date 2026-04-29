"use client";

import { useState, useEffect, useCallback } from "react";
import type { Link } from "@/types";
import { Sidebar } from "@/components/sidebar";
import { LinkCard } from "@/components/link-card";
import { AddLinkModal } from "@/components/add-link-modal";
import { LinkDetail } from "@/components/link-detail";
import { SearchIcon, PlusIcon } from "@/components/icons";

export default function Home() {
  const [links, setLinks] = useState<Link[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedLink, setSelectedLink] = useState<Link | null>(null);

  const fetchLinks = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    const res = await fetch(`/api/links?${params}`);
    const data = await res.json();
    setLinks(data.links ?? []);
    setLoading(false);
  }, [search]);

  useEffect(() => {
    const debounce = setTimeout(fetchLinks, search ? 250 : 0);
    return () => clearTimeout(debounce);
  }, [fetchLinks, search]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        document.getElementById("search-input")?.focus();
      }
      if (e.key === "n" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setShowAddModal(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div className="flex w-full min-h-screen">
      <Sidebar />

      <main className="flex-1 min-h-screen noise-bg" style={{ background: "var(--sb-bg-deep)" }}>
        <div className="relative z-10">
          {/* Top bar */}
          <header
            className="sticky top-0 z-20 flex items-center justify-between px-8 h-14 border-b backdrop-blur-md"
            style={{
              borderColor: "var(--sb-border-subtle)",
              background: "rgba(11, 14, 20, 0.85)",
            }}
          >
            {/* Search */}
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <SearchIcon className="w-4 h-4 shrink-0 text-[var(--sb-text-tertiary)]" />
              <input
                id="search-input"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search links..."
                className="w-full bg-transparent text-[13px] outline-none placeholder:opacity-40"
                style={{ color: "var(--sb-text-primary)" }}
              />
              <kbd
                className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono border"
                style={{
                  borderColor: "var(--sb-border)",
                  color: "var(--sb-text-tertiary)",
                  background: "var(--sb-bg-raised)",
                }}
              >
                &#8984;K
              </kbd>
            </div>

            {/* Add link button */}
            <button
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-all duration-150"
              style={{
                background: "var(--sb-accent)",
                color: "#fff",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--sb-accent-muted)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "var(--sb-accent)"; }}
            >
              <PlusIcon className="w-3.5 h-3.5" />
              Add Link
            </button>
          </header>

          {/* Content */}
          <div className="px-8 py-6">
            {/* Page title */}
            <div className="mb-6">
              <h1
                className="text-[28px] font-semibold tracking-tight"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {search ? `Results for "${search}"` : "All Links"}
              </h1>
              <p className="text-[13px] mt-1" style={{ color: "var(--sb-text-tertiary)" }}>
                {loading ? "Loading..." : `${links.length} link${links.length !== 1 ? "s" : ""}`}
              </p>
            </div>

            {/* Grid */}
            {!loading && links.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24">
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
                  style={{ background: "var(--sb-bg-raised)" }}
                >
                  <span className="text-[28px]">&#9875;</span>
                </div>
                <p
                  className="text-[15px] font-medium mb-1"
                  style={{ color: "var(--sb-text-secondary)" }}
                >
                  {search ? "No matches found" : "No links yet"}
                </p>
                <p className="text-[13px] mb-4" style={{ color: "var(--sb-text-tertiary)" }}>
                  {search
                    ? "Try a different search term"
                    : "Add your first link to get started"}
                </p>
                {!search && (
                  <button
                    onClick={() => setShowAddModal(true)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold transition-colors"
                    style={{ background: "var(--sb-accent)", color: "#fff" }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "var(--sb-accent-muted)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "var(--sb-accent)"; }}
                  >
                    <PlusIcon className="w-3.5 h-3.5" />
                    Add your first link
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 stagger">
                {links.map((link) => (
                  <LinkCard
                    key={link.id}
                    link={link}
                    onClick={() => setSelectedLink(link)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Modals */}
      <AddLinkModal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        onCreated={fetchLinks}
      />

      {selectedLink && (
        <LinkDetail
          link={selectedLink}
          onClose={() => setSelectedLink(null)}
          onDeleted={() => {
            setSelectedLink(null);
            fetchLinks();
          }}
        />
      )}
    </div>
  );
}
