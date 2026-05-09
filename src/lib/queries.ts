import { useQuery, useMutation, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { FilterRules, Link, DisplaySettings, LayoutPosition } from "@/types";

// Use a high page limit for batch operations like loading all collections,
// but a lower one for interactive search where responsiveness matters more.
export const BATCH_SIZE = 1000;
export const SEARCH_PAGE_SIZE = 50;

type SmartCollection = {
  id: string;
  name: string;
  description: string | null;
  filterRules?: FilterRules;
  displaySettings: DisplaySettings;
  layoutPosition: LayoutPosition | null;
};

export type SettingsData = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  theme?: "glass-dark" | "glass-light";
  glassOpacity?: number;
  glassBlur?: number;
  glassShadow?: number;
};

type PreviewResponse = {
  links: Link[];
  total: number;
  count: number;
};

type Facet = {
  type: string;
  name: string;
};

export const queryKeys = {
  collections: ["collections"] as const,
  settings: ["settings"] as const,
  facets: ["facets"] as const,
  collection: (id: string | null) => ["collection", id] as const,
  previewInfinite: (filters: FilterRules) => ["preview-infinite", filters] as const,
  collectionLinks: (id: string) => ["collection-links", id] as const,
  link: (id: string) => ["link", id] as const,
};

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`Request failed: ${url}`);
  return res.json();
}

/** Populate individual link cache entries from a list of links */
function cacheLinks(queryClient: ReturnType<typeof useQueryClient>, links: Link[]) {
  for (const link of links) {
    queryClient.setQueryData(queryKeys.link(link.id), link);
  }
}

export function useCollections() {
  return useQuery({
    queryKey: queryKeys.collections,
    queryFn: () => fetchJson<{ collections: SmartCollection[] }>("/api/collections"),
    select: (data) => data.collections ?? [],
    staleTime: 60_000,
    gcTime: 300_000,
  });
}

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => fetchJson<SettingsData>("/api/settings"),
    staleTime: 60_000,
    gcTime: 300_000,
  });
}

export function useFacets() {
  return useQuery({
    queryKey: queryKeys.facets,
    queryFn: () => fetchJson<{ facets: Facet[] }>("/api/facets"),
    select: (data) => data.facets ?? [],
    staleTime: 60_000,
    gcTime: 300_000,
  });
}

export function useCollection(id: string | null) {
  return useQuery({
    queryKey: queryKeys.collection(id),
    queryFn: () => fetchJson<SmartCollection>(`/api/collections/${id}`),
    enabled: !!id,
    staleTime: 60_000,
    gcTime: 300_000,
  });
}

export function usePreviewInfinite(filters: FilterRules, enabled: boolean = true) {
  const queryClient = useQueryClient();

  return useInfiniteQuery({
    queryKey: queryKeys.previewInfinite(filters),
    queryFn: async ({ pageParam = 0 }) => {
      const data = await fetchJson<PreviewResponse>("/api/collections/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filterRules: filters,
          limit: SEARCH_PAGE_SIZE,
          offset: pageParam,
          totalCount: true,
        }),
      });
      cacheLinks(queryClient, data.links ?? []);
      return data;
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const totalLoaded = allPages.reduce((sum, p) => sum + p.links.length, 0);
      return totalLoaded < lastPage.total ? totalLoaded : undefined;
    },
    enabled,
    staleTime: 60_000,
    gcTime: 300_000,
  });
}

export function useCollectionLinks(collectionId: string) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: queryKeys.collectionLinks(collectionId),
    queryFn: async () => {
      const data = await fetchJson<{ links: Link[]; total: number }>(
        `/api/collections/${collectionId}/links?limit=${BATCH_SIZE}&offset=0`
      );
      cacheLinks(queryClient, data.links ?? []);
      return data;
    },
    staleTime: 60_000,
    gcTime: 300_000,
  });
}

/** Read an individual link from the normalized cache */
export function useCachedLink(id: string | null) {
  return useQuery({
    queryKey: queryKeys.link(id ?? ""),
    enabled: !!id,
    staleTime: Infinity,
    gcTime: 600_000,
  });
}

export function useSaveCollection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      id?: string;
      name: string;
      filterRules: FilterRules;
      displaySettings: DisplaySettings;
    }) => {
      const { id, ...body } = params;
      const url = id ? `/api/collections/${id}` : "/api/collections";
      const method = id ? "PATCH" : "POST";
      return fetchJson<SmartCollection>(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.collections });
      queryClient.invalidateQueries({ queryKey: ["preview-infinite"] });
      queryClient.invalidateQueries({ queryKey: ["collection-links"] });
    },
  });
}

export function useSaveLayout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (layouts: { id: string; layoutPosition: LayoutPosition }[]) =>
      fetchJson("/api/collections/layout", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layouts }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.collections });
    },
  });
}

export function useSaveSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: Partial<SettingsData>) =>
      fetchJson("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings });
    },
  });
}
