import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@humansignal/ui";
import { useMemo, isValidElement } from "react";
import { Redirect, Route, Switch, useParams, useRouteMatch } from "react-router-dom";
import { useUpdatePageTitle, createTitleFromSegments } from "@humansignal/core";
import { useAccountSettingsExtension } from "./extensions";
import styles from "./AccountSettings.module.css";
import { accountSettingsSections } from "./sections";
import clsx from "clsx";
import { useAtomValue } from "jotai";
import { settingsAtom } from "./atoms";
import { useAuth } from "@humansignal/core/providers/AuthProvider";

/**
 * FIXME: This is legacy imports. We're not supposed to use such statements
 * each one of these eventually has to be migrated to core/ui
 */
import { SidebarMenu } from "apps/labelstudio/src/components/SidebarMenu/SidebarMenu";

const AccountSettingsSection = () => {
  const { permissions, user } = useAuth();
  const { extraSections = [] } = useAccountSettingsExtension();
  const { sectionId } = useParams<{ sectionId: string }>();
  const settings = useAtomValue(settingsAtom);
  // The same page padding as organization settings, with the cards in a centred column inside it.
  const shellClassName = clsx("flex min-h-full flex-1 flex-col p-wide", {
    "pl-wider": window.APP_SETTINGS.billing !== undefined,
  });
  const contentClassName = styles.accountSettings__content;

  const resolvedSections = useMemo(() => {
    return settings.data && !("error" in settings.data)
      ? accountSettingsSections(settings.data, permissions, extraSections, user)
      : [];
  }, [settings.data, permissions, extraSections, user]);

  const currentSection = useMemo(
    () => resolvedSections.find((section) => section.id === sectionId),
    [resolvedSections, sectionId],
  );

  const pageTitleText = useMemo(() => {
    if (!currentSection) return "My Account";

    if (typeof currentSection.title === "string") {
      return createTitleFromSegments([currentSection.title, "My Account"]);
    }

    const titleFromId = currentSection.id
      .split("-")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");

    return createTitleFromSegments([titleFromId, "My Account"]);
  }, [currentSection]);

  useUpdatePageTitle(pageTitleText);

  if (!currentSection && resolvedSections.length > 0) {
    return <Redirect to={`${AccountSettingsPage.path}/${resolvedSections[0].id}`} />;
  }

  if (currentSection?.rendersOwnCards) {
    return (
      <div className={shellClassName}>
        <div className={contentClassName}>
          <currentSection.component />
        </div>
      </div>
    );
  }

  return currentSection ? (
    <div className={shellClassName}>
      <div className={contentClassName}>
        <Card className="w-full" key={currentSection.id}>
          <CardHeader>
            <div className="flex flex-col gap-tight">
              <CardTitle>{currentSection.title}</CardTitle>
              {currentSection.description && (
                <CardDescription>
                  {isValidElement(currentSection.description) ? (
                    currentSection.description
                  ) : (
                    <currentSection.description />
                  )}
                </CardDescription>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <currentSection.component />
          </CardContent>
        </Card>
      </div>
    </div>
  ) : null;
};

const AccountSettingsPage = () => {
  const settings = useAtomValue(settingsAtom);
  const match = useRouteMatch();
  const { sectionId } = useParams<{ sectionId: string }>();
  const { permissions, user } = useAuth();
  const { extraSections = [] } = useAccountSettingsExtension();
  const resolvedSections = useMemo(() => {
    return settings.data && !("error" in settings.data)
      ? accountSettingsSections(settings.data, permissions, extraSections, user)
      : [];
  }, [settings.data, permissions, extraSections, user]);

  const menuItems = useMemo(
    () =>
      resolvedSections.map(({ title, id }) => ({
        title,
        path: `/${id}`,
        active: sectionId === id,
        exact: true,
      })),
    [resolvedSections, sectionId],
  );

  return (
    <div className={styles.accountSettings}>
      <SidebarMenu menuItems={menuItems} path={AccountSettingsPage.path}>
        <Switch>
          <Route path={`${match.path}/:sectionId`} component={AccountSettingsSection} />
          <Route exact path={match.path}>
            {resolvedSections.length > 0 && <Redirect to={`${match.path}/${resolvedSections[0].id}`} />}
          </Route>
        </Switch>
      </SidebarMenu>
    </div>
  );
};

AccountSettingsPage.title = "My Account";
AccountSettingsPage.path = "/user/account";
AccountSettingsPage.exact = false;
AccountSettingsPage.routes = () => [
  {
    title: () => "My Account",
    path: "/account",
    component: () => <Redirect to={AccountSettingsPage.path} />,
  },
  {
    path: `${AccountSettingsPage.path}/:sectionId?`,
    component: AccountSettingsPage,
  },
];

export { AccountSettingsPage };
