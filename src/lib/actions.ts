"use server";

import {
  getCollections as _getCollections,
  getSettings as _getSettings,
  getFacets as _getFacets,
  createCollection as _createCollection,
  updateCollection as _updateCollection,
  deleteCollection as _deleteCollection,
  saveLayout as _saveLayout,
  saveSettings as _saveSettings,
  searchLinks as _searchLinks,
} from "@/lib/data";
import type { FilterRules, DisplaySettings, LayoutPosition } from "@/types";

// These are thin re-exports so the client can call them via Server Actions.
// All heavy logic lives in data.ts (server-only).

export async function getCollections() {
  return _getCollections();
}

export async function getSettings() {
  return _getSettings();
}

export async function getFacets() {
  return _getFacets();
}

export async function createCollection(payload: {
  name: string;
  description?: string;
  filterRules: FilterRules;
  displaySettings?: DisplaySettings;
  layoutPosition?: LayoutPosition;
}) {
  return _createCollection(payload);
}

export async function updateCollection(
  id: string,
  payload: Partial<{
    name: string;
    description: string | null;
    filterRules: FilterRules;
    displaySettings: DisplaySettings;
    layoutPosition: LayoutPosition | null;
  }>
) {
  return _updateCollection(id, payload);
}

export async function deleteCollection(id: string) {
  return _deleteCollection(id);
}

export async function saveLayout(updates: { id: string; layoutPosition: LayoutPosition }[]) {
  return _saveLayout(updates);
}

export async function saveSettings(payload: Partial<{
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  theme: string;
  glassOpacity: number;
  glassBlur: number;
  glassShadow: number;
}>) {
  return _saveSettings(payload);
}

export async function searchLinks(filters: FilterRules, limit = 50, offset = 0) {
  return _searchLinks(filters, limit, offset);
}
