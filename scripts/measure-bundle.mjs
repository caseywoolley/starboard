#!/usr/bin/env node
// Reports first-load JS per prerendered route (scripts referenced by the HTML)
// plus total client chunk weight. Run after `next build`.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const root = path.resolve(".next");
const appDir = path.join(root, "server/app");

function sizes(file) {
  const buf = fs.readFileSync(file);
  return { raw: buf.length, gz: zlib.gzipSync(buf, { level: 9 }).length };
}
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;

const rows = [];
for (const name of fs.readdirSync(appDir)) {
  if (!name.endsWith(".html")) continue;
  const html = fs.readFileSync(path.join(appDir, name), "utf8");
  const srcs = new Set([...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]));
  let raw = 0, gz = 0;
  for (const src of srcs) {
    const s = sizes(path.join(root, src.replace("/_next/", "")));
    raw += s.raw; gz += s.gz;
  }
  rows.push({ route: name === "index.html" ? "/" : `/${name.replace(/\.html$/, "")}`, chunks: srcs.size, raw, gz });
}

let totalRaw = 0, totalGz = 0, count = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith(".js")) { const s = sizes(p); totalRaw += s.raw; totalGz += s.gz; count++; }
  }
})(path.join(root, "static/chunks"));

console.log("route".padEnd(16), "chunks".padStart(6), "raw".padStart(10), "gzip".padStart(10));
for (const r of rows.sort((a, b) => a.route.localeCompare(b.route))) {
  console.log(r.route.padEnd(16), String(r.chunks).padStart(6), kb(r.raw).padStart(10), kb(r.gz).padStart(10));
}
console.log(`all client chunks: ${count} files, ${kb(totalRaw)} raw, ${kb(totalGz)} gzip`);
