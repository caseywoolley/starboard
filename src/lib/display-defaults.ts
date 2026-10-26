import type { DisplaySettings } from "@/types";

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  viewMode: "list",
  showFavicon: true,
  showTitle: true,
  showDescription: false,
  showRating: false,
  showDates: false,
  showVisitCount: false,
  showSource: false,
  showTags: true,
  showUrl: false,
  showLastVisited: false,
  size: "sm",
};

/** Fresh mutable copy — use when a component will mutate display flags. */
export function makeDefaultDisplay(): DisplaySettings {
  return { ...DEFAULT_DISPLAY_SETTINGS };
}
