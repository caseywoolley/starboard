"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react";
import type { FilterRules, DisplaySettings, LayoutPosition } from "@/types";

export type SmartCollection = any;
export type SettingsData = any;
export type Facet = any;
export type Link = any;

interface StarboardContextValue {
  collections: SmartCollection[];
  settings: SettingsData | null;
  facets: Facet[];
  searchLinks: (filters: FilterRules, limit?: number, offset?: number) => Promise<{ links: Link[]; total: number }>;
  createCollection: (payload: any) => Promise<any>;
  updateCollection: (id: string, payload: any) => Promise<any>;
  deleteCollection: (id: string) => Promise<void>;
  saveLayout: (updates: any[]) => Promise<void>;
  saveSettings: (payload: any) => Promise<any>;
  isReady: boolean;
}

const StarboardContext = createContext<StarboardContextValue | null>(null);

export function StarboardProvider({ children }: { children: ReactNode }) {
  const [collections, setCollections] = useState<SmartCollection[]>([]);
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [facets, setFacets] = useState<Facet[]>([]);
  const [isReady, setIsReady] = useState(false);

  // Preload core data once on mount (single global skeleton)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [colsRes, setsRes, facsRes] = await Promise.all([
          fetch("/api/collections"),
          fetch("/api/settings"),
          fetch("/api/facets"),
        ]);
        const [cols, sets, facs] = await Promise.all([
          colsRes.json(),
          setsRes.json(),
          facsRes.json(),
        ]);
        if (!cancelled) {
          setCollections(cols.collections ?? []);
          setSettings(sets);
          setFacets(facs.facets ?? []);
        }
      } catch (e) {
        console.error("Failed to preload core data", e);
      } finally {
        if (!cancelled) setIsReady(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const searchLinks = useCallback(async (filters: FilterRules, limit = 50, offset = 0) => {
    const res = await fetch("/api/collections/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filterRules: filters, limit, offset, totalCount: true }),
    });
    return res.json();
  }, []);

  const createCollection = useCallback(async (payload: any) => {
    const res = await fetch("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const created = await res.json();
    setCollections(prev => [...prev, created]);
    return created;
  }, []);

  const updateCollection = useCallback(async (id: string, payload: any) => {
    const res = await fetch(`/api/collections/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const updated = await res.json();
    setCollections(prev => prev.map(c => c.id === id ? updated : c));
    return updated;
  }, []);

  const deleteCollection = useCallback(async (id: string) => {
    await fetch(`/api/collections/${id}`, { method: "DELETE" });
    setCollections(prev => prev.filter(c => c.id !== id));
  }, []);

  const saveLayout = useCallback(async (updates: any[]) => {
    await fetch("/api/collections/layout", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ layouts: updates }),
    });
  }, []);

  const saveSettings = useCallback(async (payload: any) => {
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const updated = await res.json();
    setSettings(updated);
    return updated;
  }, []);

  const value: StarboardContextValue = {
    collections,
    settings,
    facets,
    searchLinks,
    createCollection,
    updateCollection,
    deleteCollection,
    saveLayout,
    saveSettings,
    isReady,
  };

  return <StarboardContext.Provider value={value}>{children}</StarboardContext.Provider>;
}

export function useStarboard() {
  const ctx = useContext(StarboardContext);
  if (!ctx) throw new Error("useStarboard must be used inside StarboardProvider");
  return ctx;
}
