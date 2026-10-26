// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { CollectionCard } from "@/components/collection-card";
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";

beforeAll(() => {
  // jsdom has no ResizeObserver; the card observes its content width.
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
});

afterEach(() => cleanup());

function renderCard() {
  const onRename = vi.fn();
  render(
    <CollectionCard
      collection={{ id: "c1", name: "Reading", displaySettings: DEFAULT_DISPLAY_SETTINGS }}
      onEdit={() => {}}
      links={[]}
      linksReady
      onRename={onRename}
    />,
  );
  return { onRename };
}

const title = () => screen.getByText("Reading");
const nameInput = () => screen.getByLabelText("Collection name") as HTMLInputElement;

describe("collection card rename", () => {
  it("opens an input on double-click and commits the trimmed name on Enter", () => {
    const { onRename } = renderCard();
    fireEvent.doubleClick(title());
    expect(nameInput().value).toBe("Reading");

    fireEvent.change(nameInput(), { target: { value: "  Deep work  " } });
    fireEvent.keyDown(nameInput(), { key: "Enter" });

    expect(onRename).toHaveBeenCalledTimes(1);
    expect(onRename).toHaveBeenCalledWith("c1", "Deep work");
    expect(screen.queryByLabelText("Collection name")).toBeNull();
  });

  it("commits on blur", () => {
    const { onRename } = renderCard();
    fireEvent.doubleClick(title());
    fireEvent.change(nameInput(), { target: { value: "Reading list" } });
    fireEvent.blur(nameInput());
    expect(onRename).toHaveBeenCalledWith("c1", "Reading list");
  });

  it("cancels on Escape without renaming", () => {
    const { onRename } = renderCard();
    fireEvent.doubleClick(title());
    fireEvent.change(nameInput(), { target: { value: "Nope" } });
    fireEvent.keyDown(nameInput(), { key: "Escape" });
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Collection name")).toBeNull();
    expect(screen.getByText("Reading")).toBeTruthy();
  });

  it("ignores empty and unchanged names", () => {
    const { onRename } = renderCard();
    fireEvent.doubleClick(title());
    fireEvent.change(nameInput(), { target: { value: "   " } });
    fireEvent.keyDown(nameInput(), { key: "Enter" });
    expect(onRename).not.toHaveBeenCalled();

    fireEvent.doubleClick(title());
    fireEvent.change(nameInput(), { target: { value: "Reading" } });
    fireEvent.keyDown(nameInput(), { key: "Enter" });
    expect(onRename).not.toHaveBeenCalled();
  });

  it("keeps the rename input out of drag handling", () => {
    renderCard();
    fireEvent.doubleClick(title());
    expect(nameInput().className).toContain("collection-no-drag");
  });
});

describe("clean view and snap to fit", () => {
  it("exposes the card header and a one-shot snap action", () => {
    const onSnapToFit = vi.fn();
    render(
      <CollectionCard
        collection={{ id: "c1", name: "Reading", displaySettings: DEFAULT_DISPLAY_SETTINGS }}
        onEdit={() => {}}
        links={[]}
        linksReady
        onSnapToFit={onSnapToFit}
        cleanView
      />,
    );

    expect(screen.getByTestId("card-header")).toBeTruthy();
    expect(document.querySelector(".sb-clean-card")).toBeTruthy();
    fireEvent.click(screen.getByTestId("snap-to-fit"));
    expect(onSnapToFit).toHaveBeenCalledWith("c1");
  });
});
