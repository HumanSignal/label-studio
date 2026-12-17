import {
  LsSettingsSolidIcon,
  LsInterfacesIcon,
  AnnotationCountIcon,
  LsModelIcon,
  PredictionCountIcon,
  LsCloudIcon,
  LsWebhookIcon,
  LsWarningIcon,
} from "@humansignal/icons";
import { SidebarMenu } from "../../components/SidebarMenu/SidebarMenu";
import { WebhookPage } from "../WebhookPage/WebhookPage";
import { DangerZone } from "./DangerZone";
import { GeneralSettings } from "./GeneralSettings";
import { AnnotationSettings } from "./AnnotationSettings";
import { LabelingSettings } from "./LabelingSettings";
import { MachineLearningSettings } from "./MachineLearningSettings/MachineLearningSettings";
import { PredictionsSettings } from "./PredictionsSettings/PredictionsSettings";
import { StorageSettings } from "./StorageSettings/StorageSettings";
import "./settings.prefix.css";

const settingsItem = (page, Icon) => ({
  ...page,
  menuIcon: <Icon width={20} height={20} aria-hidden />,
});

export const MenuLayout = ({ children, ...routeProps }) => {
  return (
    <SidebarMenu
      menuItems={[
        settingsItem(GeneralSettings, LsSettingsSolidIcon),
        settingsItem(LabelingSettings, LsInterfacesIcon),
        settingsItem(AnnotationSettings, AnnotationCountIcon),
        settingsItem(MachineLearningSettings, LsModelIcon),
        settingsItem(PredictionsSettings, PredictionCountIcon),
        settingsItem(StorageSettings, LsCloudIcon),
        settingsItem(WebhookPage, LsWebhookIcon),
        settingsItem(DangerZone, LsWarningIcon),
      ].filter(Boolean)}
      path={routeProps.match.url}
      children={children}
    />
  );
};

const pages = {
  AnnotationSettings,
  LabelingSettings,
  MachineLearningSettings,
  PredictionsSettings,
  StorageSettings,
  WebhookPage,
  DangerZone,
};

export const SettingsPage = {
  title: "Settings",
  path: "/settings",
  exact: true,
  layout: MenuLayout,
  component: GeneralSettings,
  pages,
};
