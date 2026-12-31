// The contrast the default palette promises for pairs axe never measures:
// control edges (WCAG 1.4.11) and the badge/button fills a page only shows in
// certain states (1.4.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");

function tokens(selector) {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]));
}

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const x = parseInt(hex.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

for (const [theme, selector] of [["dark", ":root"], ["light", ':root[data-theme="light"]']]) {
  const c = tokens(selector);
  const pairs = [
    ["line-strong", c.panel, 3],
    ["line-strong", c["panel-2"], 3],
    ["line-strong", c.bg, 3], // the switch's thumb on its track
    ["danger-solid", "#ffffff", 4.5],
    ["warn-solid", "#000000", 4.5],
    ["muted", c["glass-bg"], 4.5], // out-of-date dimensions
  ];
  for (const [token, against, min] of pairs) {
    test(`${theme}: --${token} reaches ${min}:1 against ${against}`, () => {
      const ratio = contrast(c[token], against);
      assert.ok(ratio >= min, `${ratio.toFixed(2)}:1`);
    });
  }
}
