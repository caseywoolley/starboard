import type { DisplaySettings, FilterRules, LayoutPosition } from "@/types";
import type { OmnibarToken } from "@/types/omnibar";

/** Human-friendly name for a duplicated collection ("Reading" → "Reading copy"). */
export function nextCopyName(name: string, existingNames: Iterable<string>): string {
  const taken = new Set(existingNames);
  const base = `${name} copy`;
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = `${name} copy ${i}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** The parts of a collection a copy keeps. */
export type DuplicateableCollection = {
  id: string;
  name: string;
  filterRules?: FilterRules | string | null;
  displaySettings?: DisplaySettings | string | null;
  omnibarTokens?: OmnibarToken[] | null;
  description?: string | null;
  /** Dashboard page the original lives on. */
  dashboardId?: string | null;
  layoutPosition?: LayoutPosition | null;
};

export type DuplicateCollectionResult = {
  id: string;
  name: string;
  description: string | null;
  filterRules: FilterRules;
  displaySettings: DisplaySettings | null;
  omnibarTokens: OmnibarToken[];
  dashboardId: string | null;
  layoutPosition: LayoutPosition | null;
};

function parseMaybeJson<T>(value: T | string | null | undefined): T | null {
  if (value == null) return null;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return value;
}

function clone<T>(value: T): T {
  if (value == null) return value;
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(value);
    } catch {
      /* fall through to JSON copy */
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Builds the copy of a collection: a new id, the same page, a "… copy" name and
 * the same links (filters) and view settings as the original.
 */
export function duplicateCollection(
  source: DuplicateableCollection,
  opts: {
    /** Names already in use — the copy gets a free "… copy" name. */
    existingNames?: Iterable<string>;
    /** Where the copy is placed on its page. */
    layoutPosition?: LayoutPosition | null;
    /** Id of the copy (a fresh uuid by default). */
    id?: string;
  } = {},
): DuplicateCollectionResult {
  const filterRules = parseMaybeJson<FilterRules>(source.filterRules) ?? {};
  const displaySettings = parseMaybeJson<DisplaySettings>(source.displaySettings);
  const layoutPosition = opts.layoutPosition !== undefined ? opts.layoutPosition : source.layoutPosition ?? null;
  return {
    id: opts.id ?? crypto.randomUUID(),
    name: nextCopyName(source.name, opts.existingNames ?? []),
    description: source.description ?? null,
    filterRules: clone(filterRules),
    displaySettings: displaySettings ? clone(displaySettings) : null,
    omnibarTokens: clone(source.omnibarTokens ?? []),
    dashboardId: source.dashboardId ?? null,
    layoutPosition,
  };
}
