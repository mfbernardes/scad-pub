// returnFocus.ts: keep keyboard focus in place when the focused element goes
// away. A removed element drops focus to <body>, so the next Tab restarts at
// the top of the document (WCAG 2.4.3).
import { useEffect, useRef } from "react";

const DIALOG_CONTENT = '[data-slot="dialog-content"], [data-slot="alert-dialog-content"]';

function restorable(el: Element | null): el is HTMLElement {
  return el instanceof HTMLElement && el !== document.body && !el.closest(DIALOG_CONTENT);
}

function focusLost(): boolean {
  return !document.activeElement || document.activeElement === document.body;
}

/** `el`, then its focusable ancestors, nearest first; a popover is followed by
 *  the button that opened it. Read while `el` is still attached: afterwards the
 *  chain up to the document is gone. */
function focusChain(el: HTMLElement): HTMLElement[] {
  const chain = [el];
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.hasAttribute("tabindex")) chain.push(p);
    if (p.dataset.slot === "popover-content") {
      const trigger = document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(p.id)}"]`);
      if (trigger) chain.push(trigger);
    }
  }
  return chain;
}

function focusSurvivor(chain: HTMLElement[]): void {
  if (!focusLost()) return;
  const target = chain.find((el) => el.isConnected && !el.closest("[inert]"));
  // An ancestor is a whole region: scrolling it into view would jump the page.
  target?.focus({ preventScroll: target !== chain[0] });
}

/**
 * Call from the click handler of a control that its own action removes. Once
 * the update has committed, focus lands on `prefer`, or failing that on the
 * nearest focusable ancestor still in the page.
 */
export function keepFocus(el: HTMLElement, prefer?: HTMLElement | null): void {
  if (document.activeElement !== el) return;
  const chain = focusChain(el);
  if (prefer) chain.unshift(prefer);
  setTimeout(() => focusSurvivor(chain), 0);
}

/**
 * Rendered inside every dialog's content (ui/dialog.tsx, ui/alert-dialog.tsx).
 * Radix restores focus only to a `DialogTrigger`, and most dialogs here are
 * opened from state instead.
 *
 * The opener is tracked rather than read once: a dialog opened from the mobile
 * "⋮" menu can mount while focus is still on a menu row that is about to
 * unmount, after which the popover hands focus to the "⋮" button.
 */
export function ReturnFocus(): null {
  const chain = useRef<HTMLElement[] | null>(null);
  if (chain.current === null) {
    const active = document.activeElement;
    chain.current = restorable(active) ? focusChain(active) : [];
  }
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as Element | null;
      if (restorable(el)) chain.current = focusChain(el);
    };
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      const opener = chain.current ?? [];
      // Past Radix's own teardown, which runs after this cleanup.
      setTimeout(() => focusSurvivor(opener), 0);
    };
  }, []);
  return null;
}
