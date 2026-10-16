// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, cleanup } from "@testing-library/react";
import { useAppearanceDraftSync } from "@/hooks/use-appearance-draft-sync";
import type { SettingsData } from "@/lib/starboard-context";
import type { Dashboard } from "@/lib/dashboards";

type Props = {
  settingsData: SettingsData | null;
  activeDashboard: Dashboard | undefined;
  isPanelOpen: boolean;
};

/** Fresh object every call — same *content* but a new reference, like
 *  hydrateSettings does on every preload/delta sync. */
const mkSettings = (over: Partial<SettingsData> = {}): SettingsData => ({
  backgroundImage: null,
  backgroundOverlayOpacity: 55,
  backgroundBlur: 0,
  backgroundTintColor: null,
  backgroundTintStrength: 0,
  theme: "glass-dark",
  glassOpacity: 75,
  glassBlur: 20,
  glassShadow: 30,
  dashboards: null,
  ...over,
});

afterEach(() => cleanup());

describe("useAppearanceDraftSync", () => {
  it("applies the appearance on refreshes while the panel is closed", () => {
    const onSettingsData = vi.fn();
    const applyDraft = vi.fn();
    const { rerender } = renderHook(
      (p: Props) =>
        useAppearanceDraftSync(p.settingsData, p.activeDashboard, p.isPanelOpen, onSettingsData, applyDraft),
      { initialProps: { settingsData: mkSettings(), activeDashboard: undefined, isPanelOpen: false } as Props },
    );

    expect(applyDraft).toHaveBeenCalledTimes(1);

    // Background refresh with identical content but a NEW settingsData
    // reference — must re-apply, exactly like the old unguarded effect.
    rerender({ settingsData: mkSettings(), activeDashboard: undefined, isPanelOpen: false });
    expect(onSettingsData).toHaveBeenCalledTimes(2);
    expect(applyDraft).toHaveBeenCalledTimes(2);

    // activeDashboard reference change (e.g. dashboards memo rebuilt) — must re-apply.
    const dashboards: Dashboard[] = [{ id: "d1", name: "Page 1" }];
    rerender({ settingsData: mkSettings({ dashboards }), activeDashboard: dashboards[0], isPanelOpen: false });
    expect(applyDraft).toHaveBeenCalledTimes(3);
  });

  it("does NOT apply the appearance while the panel is open — the draft is the user's", () => {
    const onSettingsData = vi.fn();
    // Stand-in for the draft state (pendingGlass/pendingBg) the panel edits.
    let draft = "stored-look";
    const applyDraft = vi.fn(() => { draft = "fresh-look"; });
    const initial = { settingsData: mkSettings(), activeDashboard: undefined, isPanelOpen: false } as Props;
    const { rerender } = renderHook(
      (p: Props) =>
        useAppearanceDraftSync(p.settingsData, p.activeDashboard, p.isPanelOpen, onSettingsData, applyDraft),
      { initialProps: initial },
    );
    expect(applyDraft).toHaveBeenCalledTimes(1);

    // Opening the panel alone (same settingsData/activeDashboard references)
    // must not re-run the sync (open flag is read via ref).
    rerender({ ...initial, isPanelOpen: true });
    expect(onSettingsData).toHaveBeenCalledTimes(1);
    expect(applyDraft).toHaveBeenCalledTimes(1);

    // The user edits the draft in the open panel.
    draft = "user-draft";

    // A refresh arrives while open — even a pure reference change with
    // identical content — the draft must survive.
    rerender({ settingsData: mkSettings(), activeDashboard: undefined, isPanelOpen: true });
    expect(onSettingsData).toHaveBeenCalledTimes(2); // stored-settings mirror keeps updating
    expect(applyDraft).toHaveBeenCalledTimes(1);     // draft untouched
    expect(draft).toBe("user-draft");

    // A dashboards/settings change while open must also leave the draft alone.
    const dashboards: Dashboard[] = [{ id: "d1", name: "Page 1" }];
    rerender({ settingsData: mkSettings({ dashboards, glassOpacity: 90 }), activeDashboard: dashboards[0], isPanelOpen: true });
    expect(onSettingsData).toHaveBeenCalledTimes(3);
    expect(applyDraft).toHaveBeenCalledTimes(1);
    expect(draft).toBe("user-draft");
  });

  it("resumes applying refreshes once the panel is closed again", () => {
    const onSettingsData = vi.fn();
    let draft = "stored-look";
    const applyDraft = vi.fn(() => { draft = "fresh-look"; });
    const { rerender } = renderHook(
      (p: Props) =>
        useAppearanceDraftSync(p.settingsData, p.activeDashboard, p.isPanelOpen, onSettingsData, applyDraft),
      { initialProps: { settingsData: mkSettings(), activeDashboard: undefined, isPanelOpen: true } as Props },
    );

    // Open from the start: first refresh is skipped.
    expect(applyDraft).not.toHaveBeenCalled();

    // Closed (after save); the save itself changed settingsData and the next
    // refresh applies exactly as before the fix.
    rerender({ settingsData: mkSettings({ glassOpacity: 90 }), activeDashboard: undefined, isPanelOpen: false });
    rerender({ settingsData: mkSettings({ glassOpacity: 90, glassBlur: 30 }), activeDashboard: undefined, isPanelOpen: false });
    expect(applyDraft).toHaveBeenCalledTimes(2);
    expect(draft).toBe("fresh-look");
  });
});
