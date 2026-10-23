// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, fireEvent, cleanup, act } from "@testing-library/react";
import type { OmnibarToken } from "@/types/omnibar";
import { Omnibar } from "./omnibar";
import { getKeySuggestions } from "@/lib/omnibar-parameters";

afterEach(cleanup);

function setup() {
  let tokens: OmnibarToken[] = [];
  const utils = render(
    <Omnibar active onChange={() => {}} onTokensChange={(t) => { tokens = t; }} />,
  );
  const input = utils.container.querySelector<HTMLInputElement>("[data-omnibar-input]")!;
  const pillInput = () =>
    Array.from(utils.container.querySelectorAll<HTMLInputElement>("input")).find((i) => !i.hasAttribute("data-omnibar-input"));
  const type = (el: HTMLInputElement, value: string) => act(() => { fireEvent.change(el, { target: { value } }); });
  const key = (el: HTMLInputElement, k: string) => act(() => { fireEvent.keyDown(el, { key: k }); });
  act(() => { fireEvent.focus(input); });
  return { ...utils, input, pillInput, type, key, tokens: () => tokens };
}

describe("Tab autofill", () => {
  it("orders key suggestions so the best match is the first (highlighted) row", () => {
    expect(getKeySuggestions("vie")[0].key).toBe("view");
    expect(getKeySuggestions("rat")[0].key).toBe("rating");
    expect(getKeySuggestions("so")[0].key).toBe("source");
    // groups stay contiguous so the visual top row is index 0
    const cats = getKeySuggestions("e").map((p) => p.category);
    expect(cats.filter((c, i) => c !== cats[i - 1]).length).toBe(new Set(cats).size);
  });

  it("Tab accepts the highlighted key in the main input, then the highlighted value in the pill", () => {
    const { input, pillInput, type, key, tokens } = setup();
    type(input, "vie");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    key(input, "Tab");
    const pill = pillInput();
    expect(pill).toBeTruthy();
    type(pill!, "ma");
    key(pill!, "Tab");
    expect(tokens()).toEqual([expect.objectContaining({ type: "view-setting", setting: "viewMode", value: "masonry" })]);
  });

  it("Tab follows the arrow-key highlight, and the highlight resets to the top when typing", () => {
    const { input, pillInput, type, key, tokens } = setup();
    type(input, "size");
    key(input, "Tab");
    const pill = pillInput()!;
    key(pill, "ArrowDown"); // Small → Medium
    key(pill, "Tab");
    expect(tokens()[0]).toMatchObject({ type: "view-setting", setting: "size", value: "md" });

    type(input, "so");
    key(input, "ArrowDown");
    type(input, "sou"); // typing resets the highlight to the top row
    key(input, "Tab");
    expect(pillInput()).toBeTruthy();
    const options = getKeySuggestions("sou");
    expect(options[0].key).toBe("source");
  });

  it("Enter commits typed natural language instead of grabbing a suggestion", () => {
    const { input, type, key, tokens } = setup();
    type(input, "react 4+ stars");
    key(input, "Enter");
    expect(tokens().map((t) => t.type)).toEqual(["rating-filter", "text-search"]);
  });
});
