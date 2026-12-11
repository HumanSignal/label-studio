import { useCallback, useMemo, useSyncExternalStore } from "react";
import { ModalWindow } from "@humansignal/ui";
import clsx from "clsx";
import { getProjectHotkeysSettingsPath, getProjectIdFromPathname } from "@humansignal/core/lib/utils/hotkeysProject";
import { effectiveHotkeys } from "../../hotkeys/effectiveHotkeys";
import { KeyboardKey } from "./Key";
// @ts-ignore
import { HOTKEY_SECTIONS, URL_TO_SECTION_MAPPING } from "./defaults";
import type { Hotkey, Section } from "./utils";
import { getDynamicSections, getHotkeySections, getTypedDefaultHotkeys, subscribeDynamicHotkeys } from "./utils";

interface UrlMapping {
  regex: RegExp;
  section: string | string[];
}

interface GroupedHotkeys {
  [subgroup: string]: Hotkey[];
}

interface HotkeyHelpModalProps {
  sectionsToShow: string[];
}

const getCurrentSections = (): Section[] => getHotkeySections({ includeDynamic: true });
const urlMappings = URL_TO_SECTION_MAPPING as UrlMapping[];

const resolveCurrentHotkeys = (): Hotkey[] => {
  const defaultHotkeys = getTypedDefaultHotkeys({ includeDynamic: true });

  return defaultHotkeys.map((hotkey: Hotkey) => {
    const lookupKey = `${hotkey.section}:${hotkey.element}`;
    const customSetting = effectiveHotkeys.get(lookupKey);
    if (customSetting) {
      return {
        ...hotkey,
        key: customSetting.key ?? "",
        active: customSetting.active ?? hotkey.active,
        ...(customSetting.description && {
          description: customSetting.description,
        }),
      };
    }
    return hotkey;
  });
};

let helpSnapshot: Hotkey[] | null = null;
let helpSnapshotVersion = -1;

const getHelpHotkeysSnapshot = (): Hotkey[] => {
  const version = effectiveHotkeys.getVersion();
  if (helpSnapshot && version === helpSnapshotVersion) return helpSnapshot;
  helpSnapshot = resolveCurrentHotkeys();
  helpSnapshotVersion = version;
  return helpSnapshot;
};

const subscribeToHotkeyChanges = (listener: () => void): (() => void) => {
  const unsubEffective = effectiveHotkeys.subscribe(listener);
  const unsubDynamic = subscribeDynamicHotkeys(() => {
    helpSnapshot = null;
    listener();
  });
  return () => {
    unsubEffective();
    unsubDynamic();
  };
};

const absoluteURL = (path: string): string =>
  [(window.APP_SETTINGS?.hostname ?? "").replace(/([/]+)$/, ""), path.replace(/^([/]+)/, "")].join("/");

const useCurrentHotkeys = (): Hotkey[] =>
  useSyncExternalStore(subscribeToHotkeyChanges, getHelpHotkeysSnapshot, getHelpHotkeysSnapshot);

const HotkeyHelpModal = ({ sectionsToShow }: HotkeyHelpModalProps) => {
  const hotkeys = useCurrentHotkeys();
  const projectId = getProjectIdFromPathname(window.location.pathname);
  const customizationPath = absoluteURL(projectId ? getProjectHotkeysSettingsPath(projectId) : "/user/account/hotkeys");
  const customizationLabel = projectId ? "Customize for this project" : "Customize hotkeys";

  const handleCustomizeClick = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      window.location.href = customizationPath;
    },
    [customizationPath],
  );

  const renderSection = useCallback(
    (sectionId: string) => {
      const currentSections = getCurrentSections();
      const section = currentSections.find((s: Section) => s.id === sectionId);
      if (!section) return null;

      const sectionHotkeys = hotkeys.filter((h: Hotkey) => h.section === sectionId);
      if (sectionHotkeys.length === 0) return null;

      const groupedHotkeys = sectionHotkeys.reduce((groups: GroupedHotkeys, hotkey: Hotkey) => {
        const subgroup = hotkey.subgroup || "default";
        if (!groups[subgroup]) {
          groups[subgroup] = [];
        }
        groups[subgroup].push(hotkey);
        return groups;
      }, {});

      const subgroups = Object.keys(groupedHotkeys).sort((a, b) => {
        if (a === "default") return -1;
        if (b === "default") return 1;
        return a.localeCompare(b);
      });

      return (
        <div key={sectionId} className="border border-neutral-border rounded-lg">
          <div className="px-base py-base border-b border-neutral-border">
            <h3 className="font-medium">{section.title}</h3>
            <p className="text-sm text-neutral-content-subtler">{section.description}</p>
          </div>

          <div className="p-base">
            <div className="space-y-tight">
              {subgroups.map((subgroup) => (
                <div
                  key={subgroup}
                  className={clsx(
                    subgroup !== "default" && "mt-base pt-tight border rounded-md border-neutral-border p-base",
                  )}
                >
                  {subgroup !== "default" && (
                    <div className="mb-base">
                      <div className="text-sm font-medium mb-tighter capitalize">
                        {currentSections.find((s: Section) => s.id === subgroup)?.title || subgroup}
                      </div>
                      {currentSections.find((s: Section) => s.id === subgroup)?.description && (
                        <div className="text-xs text-neutral-content-subtler">
                          {currentSections.find((s: Section) => s.id === subgroup)?.description}
                        </div>
                      )}
                    </div>
                  )}

                  {groupedHotkeys[subgroup].map((hotkey: Hotkey) => (
                    <div key={`${section.id}-${hotkey.element}`} className="flex items-center justify-between py-tight">
                      <div>
                        <div className="font-medium text-neutral-content">{hotkey.label}</div>
                        {hotkey.description && (
                          <div className="text-sm text-neutral-content-subtler">{hotkey.description}</div>
                        )}
                      </div>
                      {hotkey.active === false || !hotkey.key ? (
                        <span className="text-sm text-neutral-content-subtler">Disabled</span>
                      ) : (
                        <KeyboardKey>{hotkey.key}</KeyboardKey>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    },
    [hotkeys],
  );

  const modalContent = useMemo(
    () => (
      <div className="flex flex-col">
        <div className="px-wide py-base border-b border-neutral-border">
          <p className="text-sm text-neutral-content-subtler">
            View all available keyboard shortcuts.&nbsp;
            <a
              href={customizationPath}
              onClick={handleCustomizeClick}
              className="text-primary-content hover:underline hover:text-primary-content-hover"
            >
              {customizationLabel}
            </a>
          </p>
        </div>

        <div className="px-wide py-wide overflow-y-auto scrollbar-thin scrollbar-thumb-neutral-border-bold scrollbar-track-transparent">
          <div className="space-y-wide">{sectionsToShow.map((sectionId) => renderSection(sectionId))}</div>
        </div>
      </div>
    ),
    [sectionsToShow, renderSection, customizationPath, customizationLabel, handleCustomizeClick],
  );

  return modalContent;
};

const determineSectionsToShow = (sectionOrUrl?: string | string[]): string[] => {
  let sectionsToShow: string[] = [];

  if (sectionOrUrl) {
    if (typeof sectionOrUrl === "string" && (sectionOrUrl.startsWith("http") || sectionOrUrl.startsWith("/"))) {
      for (const mapping of urlMappings) {
        if (mapping.regex.test(sectionOrUrl)) {
          if (Array.isArray(mapping.section)) {
            sectionsToShow = [...sectionsToShow, ...mapping.section];
          } else {
            sectionsToShow.push(mapping.section);
          }
        }
      }
    } else {
      sectionsToShow = Array.isArray(sectionOrUrl) ? sectionOrUrl : [sectionOrUrl];
    }
  } else {
    const currentUrl = window.location.pathname + window.location.search;
    for (const mapping of urlMappings) {
      if (mapping.regex.test(currentUrl)) {
        if (Array.isArray(mapping.section)) {
          sectionsToShow = [...sectionsToShow, ...mapping.section];
        } else {
          sectionsToShow.push(mapping.section);
        }
      }
    }
  }

  sectionsToShow = [...new Set(sectionsToShow)];

  // If dynamic sections are active (from an active custom interface project),
  // append them so project-specific component shortcuts appear in the help modal!
  const dynamicSections = getDynamicSections();
  if (dynamicSections.length > 0) {
    for (const ds of dynamicSections) {
      if (!sectionsToShow.includes(ds.id)) {
        sectionsToShow.push(ds.id);
      }
    }
  }

  if (sectionsToShow.length === 0) {
    sectionsToShow = getCurrentSections().map((section: Section) => section.id);
  }

  return sectionsToShow;
};

/**
 * The keyboard shortcuts reference. `sections` is a section id, a list of ids, or a URL to match;
 * without it the dialog shows the sections for the current page.
 */
export const HotkeyHelpDialog = ({
  open,
  onOpenChange,
  sections,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections?: string | string[];
}) => (
  <ModalWindow
    open={open}
    onOpenChange={onOpenChange}
    title="Keyboard Shortcuts"
    size="large"
    bodyClassName="!p-0"
    dataTestId="hotkey-help-modal"
  >
    {open && <HotkeyHelpModal sectionsToShow={determineSectionsToShow(sections)} />}
  </ModalWindow>
);
