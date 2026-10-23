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
  background?: { service_worker?: string };
};

// https://starboard-staging.vercel.app/* -> starboard-staging.vercel.app
const newTabHost = manifest.host_permissions
  .find((h) => h.includes("starboard-staging"))
  ?.replace("https://", "")
  .replace("/*", "");

const background = read(manifest.background?.service_worker ?? "background.js");
const newtabJs = read("newtab.js");
const newtabHtml = read("newtab.html");

describe("extension new tab", () => {
  it("is a valid MV3 manifest that overrides the new-tab page", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.chrome_url_overrides?.newtab).toBe("newtab.html");
  });

  it("keeps the existing permissions unchanged", () => {
    expect(manifest.permissions).toEqual(["bookmarks", "storage", "alarms", "webNavigation", "cookies"]);
  });

  it("declares no permission the extension never uses", () => {
    const usage: Record<string, RegExp> = {
      bookmarks: /chrome\.bookmarks\./,
      storage: /chrome\.storage\./,
      alarms: /chrome\.alarms\./,
      webNavigation: /chrome\.webNavigation\./,
      cookies: /chrome\.cookies\./,
    };
    // "cookies" only needs to appear in the browser-side code (background.js
    // calls chrome.cookies; the pure helper takes the api object as an argument).
    const serverSide = background;
    for (const p of manifest.permissions) expect(serverSide, `permission "${p}" is unused`).toMatch(usage[p]!);
  });

  it("ships a newtab.html that references newtab.js as a module without inline scripts", () => {
    const html = newtabHtml;
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts).toHaveLength(1);
    expect(scripts[0]![1]).toContain('type="module"');
    expect(scripts[0]![1]).toContain('src="newtab.js"');
    expect(scripts[0]![2].trim()).toBe("");
    expect(html).toContain('src="newtab.js"');
  });

  it("frames the host declared in host_permissions, with a dark full-viewport frame", () => {
    expect(newTabHost).toBeTruthy();
    // The src is assigned from JS (after the cookie repair), never static HTML.
    const iframe = newtabHtml.match(/<iframe\b[^>]*>/)?.[0] ?? "";
    expect(iframe).toContain('id="app"');
    expect(iframe).not.toMatch(/\bsrc=/);
    expect(iframe).not.toMatch(/src="https:/);
    expect(newtabJs).toContain(`const TARGET = "https://${newTabHost}/"`);
    expect(newtabJs).toMatch(/iframe\.src = target/);
    expect(newtabHtml).toMatch(/width:\s*100vw/);
    expect(newtabHtml).toMatch(/height:\s*100vh/);
    expect(newtabHtml).toMatch(/#0b0e14/);
  });

  it("normalises the Clerk dev-browser cookie before framing it", () => {
    expect(newtabJs).toMatch(/normalizeAll\(chrome, clerkCookieHosts\(apiBase\)\)/);
    expect(newtabJs).toMatch(/COOKIE_FIX_TIMEOUT_MS/);
    expect(newtabJs).toContain('from "./lib/clerk-cookies.js"');
  });

  it("keeps the redirect fallback behind a MODE switch", () => {
    // Frame mode is the default; redirect mode must stay available.
    expect(newtabJs).toMatch(/const MODE = "frame"/);
    expect(newtabJs).toContain('"redirect"');
    expect(newtabJs).toMatch(/location\.replace\(/);
    expect(newtabJs).toContain(`https://${newTabHost}`);
  });

  it("has no escape-hatch link to open the app in a tab", () => {
    expect(newtabHtml).not.toContain('id="open-in-tab"');
    expect(newtabHtml).not.toContain("Open in tab");
    expect(newtabJs).not.toContain("open-in-tab");
    expect(newtabJs).not.toMatch(/\.focus\(/);
    const attrsOnly = newtabHtml.replace(/<!--[\s\S]*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
    expect(attrsOnly).not.toMatch(/autofocus/i);
  });
});
