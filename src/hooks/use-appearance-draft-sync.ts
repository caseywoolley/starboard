import { useEffect, useLayoutEffect, useRef } from "react";
import type { Dashboard } from "@/lib/dashboards";
import type { SettingsData } from "@/lib/starboard-context";

/**
 * Keeps the stored-settings mirror in sync and (re)applies the appearance
 * whenever a fresh settings snapshot or active dashboard arrives.
 *
 * While the Appearance settings panel is open, the pending glass/bg draft
 * belongs to the user, so background refreshes (tab-return live refresh,
 * delta sync, preload -> hydrateSettings replacing the settings row with a
 * new object) must NOT call `applyDraft` — only the stored-settings mirror
 * keeps updating. The panel-open flag is read through a ref so toggling it
 * does not itself re-run the sync; closing the panel saves first, and the
 * resulting settingsData change re-syncs from the fresh snapshot as usual.
 */
export function useAppearanceDraftSync(
  settingsData: SettingsData | null,
  activeDashboard: Dashboard | undefined,
  isPanelOpen: boolean,
  onSettingsData: (settings: SettingsData) => void,
  applyDraft: (settings: SettingsData, activeDashboard: Dashboard | undefined) => void,
) {
  const isPanelOpenRef = useRef(isPanelOpen);
  // Keep the ref current without re-running the sync effect when only the
  // panel toggles. A layout effect runs before the passive sync effect below,
  // so the guard always sees the latest value in the same commit.
  useLayoutEffect(() => {
    isPanelOpenRef.current = isPanelOpen;
  }, [isPanelOpen]);

  useEffect(() => {
    if (!settingsData) return;
    onSettingsData(settingsData);
    if (isPanelOpenRef.current) return; // draft is the user's; don't clobber it
    applyDraft(settingsData, activeDashboard);
  }, [settingsData, activeDashboard, onSettingsData, applyDraft]);
}
