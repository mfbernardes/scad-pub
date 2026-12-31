// browser.mjs: the Playwright driving shared by smoke.mjs, screenshots.mjs and
// capture-screens.mjs: Chromium launch, render-completion polling, design
// switching, welcome-popup dismissal, and the force-theme-then-reload dance.
// Everything here reads the stable literal class hooks the app keeps for the
// scripts (`.render-status`, `.command-bar__design-picker`, …): keeping those
// selectors in one place so a hook rename is a one-file fix.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// The forced-theme storage key is namespaced by the active config's `id`
// (see src/lib/theme.ts's ns(), and vite.config.ts's %APP_THEME_KEY%); read
// it from the generated schema (like smoke.mjs does) so these scripts work
// against a custom-id config too. Falls back to the default "scadpub" id if
// the schema hasn't been generated yet.
function configId() {
  try {
    const schema = JSON.parse(
      readFileSync(fileURLToPath(new URL("../../src/generated/designs.json", import.meta.url)), "utf-8")
    );
    return schema.id || "scadpub";
  } catch {
    return "scadpub";
  }
}

// Every script here drives by ARIA role + accessible name and matches literal
// renderStatus/UI-copy strings (see smoke.mjs), which are only stable under
// English chrome text. Pin every context/page this file and its callers
// create to en-US so a host machine's own locale (which Chromium otherwise
// inherits) can never flip the app's language under the harness — see
// CLAUDE.md's Phase 2 i18n note. Spread this into every `newContext`/`newPage`
// options object; a caller's own `locale` (there is none today) would still
// win by ordering it after this spread.
export const PINNED_LOCALE = { locale: "en-US" };

/** Launch headless Chromium, honouring the executable-path override used by
 *  environments that ship their own browser (no `playwright install`). */
// The server + browser + base-URL dance every driving script opens with, and
// the teardown every one of them has to remember. Four copies of it existed,
// and they had already drifted on which of the two things they closed.
//
// `pageOptions` goes to newPage (the vis run pins a viewport and DPR); pass
// `page: false` for a script that opens its own contexts.
export { makeCheck } from "./check.mjs";

export async function bootstrap({ pageOptions, page: wantPage = true } = {}) {
  const { startServer } = await import("../serve-dist.mjs");
  const { server, port, basePath } = await startServer();
  const base = `http://127.0.0.1:${port}${basePath}`;
  const browser = await launchChromium();
  const page = wantPage ? await browser.newPage({ ...PINNED_LOCALE, ...pageOptions }) : null;
  return {
    base,
    browser,
    page,
    server,
    async close() {
      await browser.close();
      server.close();
    },
  };
}

export function launchChromium(options = {}) {
  return chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    ...options,
  });
}

/** The render-status live region ("Render status: 123 ms" / "… (cached)" /
 *  "… Failed (exit N)"), found by its `.render-status` hook. */
export const renderStatusText = (page) =>
  page.locator(".render-status").first().textContent();

/** Wait until a render has completed: the status text carries a "N ms" figure
 *  only for a finished render. Throws on timeout: callers that tolerate a
 *  missing render (e.g. pure screenshot capture) should `.catch()` it. */
export async function waitRendered(page, { timeout = 60000 } = {}) {
  await page.waitForFunction(
    () => /\d+ ms/.test(document.querySelector(".render-status")?.textContent || ""),
    undefined,
    { timeout }
  );
}

/**
 * Switch to the design with the given picker label and kick off its render.
 * The picker is a shadcn/ui (Radix) Select with no native <option> elements, so
 * we click the trigger then the option by its visible text. Single-design
 * configs have no picker: the click is skipped. Pass `label: undefined` to
 * skip the picker entirely and nudge the current design to render.
 * Does not wait for completion: follow with waitRendered().
 */
export async function selectDesign(page, label, { mobile = false } = {}) {
  if (label !== undefined) {
    const sel = mobile
      ? '.mobile-top-bar__center [data-slot="select-trigger"]'
      : '.command-bar__design-picker [data-slot="select-trigger"]';
    const trigger = page.locator(sel);
    if (await trigger.count()) {
      await trigger.click();
      await page.getByRole("option", { name: label, exact: true }).click();
    } else {
      // Gallery picker (ui.gallery: true) has no select. The current design's
      // name opens a card-grid dialog instead; each card is a button[data-design]
      // whose heading is exactly the design label. Mirror the capture harness.
      const openBtn = (mobile
        ? page.locator(".mobile-top-bar__center")
        : page.locator(".command-bar__design-picker")
      ).getByRole("button", { name: "Choose a design" });
      if (await openBtn.count()) {
        await openBtn.first().click();
        const dialog = page.locator('[role="dialog"]:visible').first();
        await dialog.waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
        await dialog
          .locator("button[data-design]")
          .filter({ has: page.getByText(label, { exact: true }) })
          .first()
          .click();
        await dialog.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
      }
    }
    // Clear the cached "ok" state so a following waitRendered can't pass on
    // the previous design's render. Re-selecting the design already showing
    // starts no render, so this legitimately times out — keep the `undefined`
    // arg slot: dropping it makes the options object the page function's
    // ARGUMENT and silently restores Playwright's 30s default.
    await page
      .waitForFunction(
        () => !/\d+ ms/.test(document.querySelector(".render-status")?.textContent || ""),
        undefined,
        { timeout: 5000 }
      )
      .catch(() => {});
  }
  // Every design renders once on first view; if a "Render now" button is present
  // (auto-render off + pending changes), click it to be safe.
  const renderBtn = page.getByRole("button", { name: /update now/i }).first();
  if (await renderBtn.count()) await renderBtn.click().catch(() => {});
}

/** Dismiss the config-driven welcome popup (schema.popup) if it is showing.
 *  It overlays the app behind a modal backdrop that intercepts pointer events,
 *  so it must go before driving the UI. The primary button's label is
 *  config-driven (schema.popup.button), so target the stable `.notice-ok` hook
 *  instead of a fixed "OK" text. That button also opens the design picker, so
 *  press Escape afterwards to close it and leave the UI clean. No-op when no
 *  dialog is open. */
export async function dismissWelcomePopup(page) {
  const dialog = page.getByRole("dialog");
  if (!(await dialog.count())) return;
  const okButton = dialog.locator(".notice-ok");
  if (await okButton.count()) {
    // Button-mode popup: the primary CTA dismisses it. That button also opens
    // the design picker, so press Escape afterwards to leave the UI clean.
    await okButton.click().catch(() => {});
    await dialog.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
    await page.keyboard.press("Escape").catch(() => {});
  } else {
    // Picker-mode popup (popup.mode: "picker") has no CTA. It shows design
    // cards and dismisses when one is chosen. Click the first card. The card
    // lives in the popup's own portal, not inside `.bottom-sheet`, so this
    // dismissal doesn't trip the first-visit swipe-up sheet hint (which only
    // retires on a pointerdown within the sheet). No Escape is needed: the
    // popup closes itself and nothing else is left open.
    await dialog.locator("button[data-design]").first().click().catch(() => {});
    await dialog.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  }
  // A closing dialog stays mounted for its exit animation, with the page behind
  // it already reachable by role: the next click would land on the wrong layer.
  await page
    .locator('[data-slot="dialog-content"]')
    .first()
    .waitFor({ state: "detached", timeout: 3000 })
    .catch(() => {});
}

// Shared timeout for openDialog/waitDialogClosed below: every hand-rolled
// dialog-visibility wait across smoke.mjs used 3000ms except two 2000ms
// outliers (still passable via the `timeout` option), so this is the one
// place that constant lives now.
const DIALOG_TIMEOUT = 3000;

// `name` is the accessible name, or an options object passed straight through
// to getByRole when a caller needs more (`{ name, exact: true }`), or undefined
// for "whatever dialog is open" — which is what a script driving a single
// modal flow wants, and what it otherwise hand-rolls.
function dialogLocator(page, name) {
  if (name === undefined) return page.getByRole("dialog");
  return page.getByRole("dialog", typeof name === "string" ? { name } : name);
}

/** Wait for a `role="dialog"` to become visible, then return its locator (so a
 *  caller can keep interacting with it: e.g. `.locator(...)`/`.getByRole(...)`
 *  for a footer button, without a second lookup). `first` relaxes Playwright's
 *  strict mode for a caller that only wants to know one matched. Throws on
 *  timeout, same as `waitRendered` above: callers that only want to know
 *  WHETHER it opened should `.catch()` it. */
export async function openDialog(page, name, { timeout = DIALOG_TIMEOUT, first = false } = {}) {
  const base = dialogLocator(page, name);
  const dialog = first ? base.first() : base;
  await dialog.waitFor({ state: "visible", timeout });
  return dialog;
}

/** Wait for a `role="dialog"` to be gone. It only WAITS: dismissing the dialog
 *  is the caller's job.
 *  Playwright's "hidden" wait state matches both a fully unmounted dialog and
 *  one that's merely display:none/zero-size, covering every close pattern
 *  the app uses (a Dialog that unmounts vs. one that only hides) with a
 *  single helper — including the `detached` the e2e script used to ask for,
 *  which is the strictly narrower of the two. Throws on timeout: callers that
 *  tolerate a dialog staying open (a best-effort cleanup step) should
 *  `.catch()` it. */
export async function waitDialogClosed(page, name, { timeout = DIALOG_TIMEOUT } = {}) {
  await dialogLocator(page, name).waitFor({ state: "hidden", timeout });
}

/** Navigate to `base` with the given theme forced. Load once to establish the
 *  origin (localStorage isn't available on about:blank), set the persisted
 *  theme, then reload so it applies before first paint. The storage key is
 *  `${config.id}.theme`, read from the generated schema so this also works
 *  against a custom-id config (default id "scadpub" behaves as before). */
export async function gotoWithTheme(page, base, theme) {
  await page.goto(base, { waitUntil: "load" });
  const key = `${configId()}.theme`;
  await page.evaluate(({ key, t }) => localStorage.setItem(key, t), { key, t: theme });
  await page.reload({ waitUntil: "load" });
}
