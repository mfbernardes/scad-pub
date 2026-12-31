import { Toaster as Sonner, type ToasterProps } from "sonner";
import { t } from "../../lib/i18n";
import { useLocale } from "../../lib/localeStore";

// App-themed Sonner: the project resolves its own theme (data-theme) rather than
// using next-themes, so the caller passes the resolved theme. Toast surfaces use
// the existing palette variables, so they follow the active theme automatically.
//
// top-center, not bottom-center: the export dock (Download/Share, plus the
// after-export panel) floats bottom-center on both layouts, and a
// bottom-anchored toast ("Copied share link", "Model downloaded") landed
// right on top of it. Top offsets clear the desktop CommandBar / mobile top
// bar respectively — Sonner switches to `mobileOffset` below its own 600px
// breakpoint, so both are set. `mobileOffset` also folds in the safe-area
// inset directly (Sonner offsets aren't restyled by app CSS, so this can't
// reuse the `--safe-area-top` custom property the rest of the shell shares).
function Toaster({ theme = "dark", ...props }: ToasterProps) {
  useLocale(); // subscription only: re-render this component's t() call on a locale switch
  return (
    <Sonner
      theme={theme}
      className="toaster group"
      position="top-center"
      toastOptions={{
        closeButtonAriaLabel: t("common.closeNotification"),
        // Sonner draws it at 20px; WCAG 2.5.8 asks for 24.
        classNames: { closeButton: "min-h-6 min-w-6" },
      }}
      offset={{ top: "4.5rem" }}
      mobileOffset={{ top: "calc(env(safe-area-inset-top, 0px) + 4rem)" }}
      style={
        {
          "--normal-bg": "var(--panel)",
          "--normal-text": "var(--text)",
          "--normal-border": "var(--line)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
