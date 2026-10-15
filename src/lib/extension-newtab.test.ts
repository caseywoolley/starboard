import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const EXTENSION = fileURLToPath(new URL("../../extension", import.meta.url));

const read = (rel: string) => readFileSync(`${EXTENSION}/${rel}`, "utf8");

const manifest = JSON.parse(read("manifest.json")) as {
  manifest_version: number;
  chrome_url_overrides?: { newtab: string };
  permissions: string[];
  host_permissions: string[];
};

// https://starboard-staging.vercel.app/* -> starboard-staging.vercel.app
const newTabHost = manifest.host_permissions
  .find((h) => h.includes("starboard-staging"))
  ?.replace("https://", "")
  .replace("/*", "");

describe("extension new tab", () => {
  it("is a valid MV3 manifest that overrides the new-tab page", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.chrome_url_overrides?.newtab).toBe("newtab.html");
  });

  it("keeps the existing permissions unchanged", () => {
    expect(manifest.permissions).toEqual(["bookmarks", "storage", "alarms", "webNavigation"]);
  });

  it("ships a newtab.html that references newtab.js without inline scripts", () => {
    const html = read("newtab.html");
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts).toHaveLength(1);
    expect(scripts[0][1]).toContain('src="newtab.js"');
    expect(scripts[0][2].trim()).toBe("");
    expect(html).toContain('src="newtab.js"');
  });

  it("location.replaces to the host declared in host_permissions", () => {
    expect(newTabHost).toBeTruthy();
    const js = read("newtab.js");
    expect(js).toMatch(/location\.replace\(/);
    expect(js).toContain(`https://${newTabHost}`);
  });
});
