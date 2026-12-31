// PanelFooter.tsx: the parameter-scoped footer row: the Live-preview
// (auto-render) switch. Shared by the desktop ParamPanel (pinned under the
// whole panel) and the mobile SheetTabs (pinned inside the Parameters tab);
// only the container class differs. Reset-to-defaults is not here: the
// preset-diff strip (PresetDiffBar, at the top of the Parameters tab) is the
// single restore control, see that file.
import type { ReactNode } from "react";
import { useAppActions } from "../lib/appActions";
import { Switch } from "./ui/switch";
import { Label } from "./ui/label";
import { t } from "../lib/i18n";
import { useLocale } from "../lib/localeStore";

export function PanelFooter({
  autoRender,
  className,
  children,
}: {
  autoRender: boolean;
  className: string;
  /** Layout-specific controls after the switch. */
  children?: ReactNode;
}) {
  useLocale(); // subscription only: re-render this component's t() calls on a locale switch
  const { autoRenderChange } = useAppActions();
  return (
    <div className={className}>
      {/* Live preview (auto-render) lives here, with the settings it governs,
          rather than in the output toolbar: it's a mode that's rarely toggled.
          Wording comes from the catalogue: the SAME keys the mobile ⋮ menu
          reads (BarActions), so a deployment's `strings` override doesn't
          change the label halfway across the breakpoint. */}
      <Label
        className="auto-render inline-flex cursor-pointer select-none items-center gap-[0.35rem] text-[0.85rem] leading-normal font-normal text-muted-foreground hover:text-foreground"
        title={t("settings.livePreviewTitle")}
      >
        <Switch
          checked={autoRender}
          onCheckedChange={autoRenderChange}
          aria-label={t("settings.livePreview")}
        />
        {t("settings.livePreview")}
      </Label>
      {children}
    </div>
  );
}
