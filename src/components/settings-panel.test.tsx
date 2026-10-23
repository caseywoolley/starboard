// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { SettingsPanel } from "@/components/settings-panel";
import { getGlassTheme } from "@/lib/glass-theme";
import { useIsNewTabContext } from "@/lib/embed-context";

vi.mock("@/lib/embed-context", () => ({
  useIsNewTabContext: vi.fn(),
}));

const mockedUseIsNewTabContext = vi.mocked(useIsNewTabContext);

const GLASS = getGlassTheme({ isLight: false, opacity: 0.75, blur: 20, shadow: 0.3 });

function renderPanel() {
  return render(
    <SettingsPanel
      open
      onClose={() => {}}
      onOpen={() => {}}
      glass={{ theme: "glass-dark", opacity: 75, blur: 20, shadow: 30 }}
      glassTheme={GLASS}
      onChangeGlass={() => {}}
      original={null}
      bg={{
        backgroundImage: null,
        backgroundOverlayOpacity: 0,
        backgroundBlur: 0,
        backgroundTintColor: null,
        backgroundTintStrength: 0,
      }}
      onChangeBg={() => {}}
    />,
  );
}

beforeEach(() => {
  mockedUseIsNewTabContext.mockReturnValue(true);
});

afterEach(() => cleanup());

describe("settings panel", () => {
  it("opens the board in a new tab", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    renderPanel();

    fireEvent.click(screen.getByTestId("open-in-new-tab"));

    expect(open).toHaveBeenCalledTimes(1);
    const [url, target] = open.mock.calls[0];
    expect(url).toBe(window.location.href);
    expect(target).toBe("_blank");
    open.mockRestore();
  });

  it("links to the import page", () => {
    renderPanel();
    const link = screen.getByTestId("import-bookmarks");
    expect(link.getAttribute("href")).toBe("/import");
  });

  it("hides the open in new tab button outside a new-tab context", () => {
    mockedUseIsNewTabContext.mockReturnValue(false);
    renderPanel();

    expect(screen.queryByTestId("open-in-new-tab")).toBeNull();
    expect(screen.getByTestId("import-bookmarks")).toBeTruthy();
  });
});
