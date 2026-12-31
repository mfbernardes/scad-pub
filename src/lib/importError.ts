import { toast } from "sonner";

/** Report a failed import until the visitor dismisses it: the message names the
 *  file and the reason, which the default few seconds don't leave time to read
 *  (WCAG 2.2.1). A retry replaces it rather than stacking. */
export function importError(message: string): void {
  toast.error(message, { id: "import-error", duration: Infinity, closeButton: true });
}
