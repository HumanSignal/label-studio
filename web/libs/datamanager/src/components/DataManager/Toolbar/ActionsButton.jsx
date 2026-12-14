import { CaretDownIcon, IconChevronRight, IconTrash } from "@humansignal/icons";
import { Button, EnterpriseBadge } from "@humansignal/ui";
import { inject, observer } from "mobx-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useActions } from "../../../hooks/useActions";
import { cn } from "../../../utils/bem";
import { Dropdown } from "@humansignal/ui";
import { ActionDialog } from "./ActionDialog";
import { Menu } from "../../Common/Menu/Menu";
import "./ActionsButton.prefix.css";

const injector = inject(({ store }) => ({
  store,
  hasSelected: store.currentView?.selected?.hasSelected ?? false,
}));

const ActionButton = ({ action, parentRef, store, openDialog }) => {
  const isDeleteAction = action.id.includes("delete");
  const hasChildren = !!action.children?.length;
  const submenuRef = useRef();

  const onClick = useCallback(
    (e) => {
      e.preventDefault();
      if (action.disabled) return;
      action?.callback
        ? action?.callback(store.currentView?.selected?.snapshot, action)
        : invokeAction(action, isDeleteAction, store, openDialog);
      parentRef?.current?.close?.();
    },
    [store.currentView?.selected, action, isDeleteAction, parentRef, store, openDialog],
  );

  const titleContainer = (
    <Menu.Item
      key={action.id}
      className={cn("actionButton")
        .mod({
          hasSeperator: isDeleteAction,
          hasSubMenu: action.children?.length > 0,
          isSeparator: action.isSeparator,
          isTitle: action.isTitle,
          danger: isDeleteAction,
          disabled: action.disabled,
        })
        .toClassName()}
      size="small"
      onClick={onClick}
      aria-label={action.title}
    >
      <div
        className={cn("actionButton").elem("titleContainer").toClassName()}
        {...(action.disabled ? { title: action.disabledReason } : {})}
      >
        <div className={cn("actionButton").elem("title").toClassName()}>
          {action.title}
          {action.enterprise_badge && <EnterpriseBadge className="ml-tightest" look="ghost" />}
        </div>
        {hasChildren ? <IconChevronRight className={cn("actionButton").elem("icon").toClassName()} /> : null}
      </div>
    </Menu.Item>
  );

  if (hasChildren) {
    return (
      <Dropdown.Trigger
        key={action.id}
        align="top-right-outside"
        toggle={false}
        ref={submenuRef}
        content={
          <ul className={cn("actionButton-submenu").toClassName()}>
            {action.children.map((childAction) => (
              <ActionButton
                key={childAction.id}
                action={childAction}
                parentRef={parentRef}
                store={store}
                openDialog={openDialog}
              />
            ))}
          </ul>
        }
      >
        {titleContainer}
      </Dropdown.Trigger>
    );
  }

  return (
    <Menu.Item
      size="small"
      key={action.id}
      variant={isDeleteAction ? "negative" : undefined}
      onClick={onClick}
      className={`actionButton${action.isSeparator ? "_isSeparator" : action.isTitle ? "_isTitle" : ""} ${
        action.disabled ? "actionButton_disabled" : ""
      }`}
      icon={isDeleteAction && <IconTrash />}
      title={action.disabled ? action.disabledReason : null}
      aria-label={action.title}
      disabled={action.disabled}
      tooltip={action.disabled_reason}
      tooltipAlignment="bottom-center"
    >
      <span className="flex items-center justify-between gap-base w-full">
        {action.title}
        {action.enterprise_badge && <EnterpriseBadge look="ghost" children="" />}
      </span>
    </Menu.Item>
  );
};

const invokeAction = (action, destructive, store, openDialog) => {
  if (action.dialog) {
    const { text, form, title, details, ok_text: actionOkText } = action.dialog;

    // Generate dynamic content for destructive actions
    let dialogTitle = title;
    let dialogText = text;
    let okButtonText = actionOkText ?? "OK";

    if (destructive && !title) {
      // Extract object type from action ID and title
      const objectMap = {
        delete_tasks: "tasks",
        delete_annotations: "annotations",
        delete_predictions: "predictions",
        delete_reviews: "reviews",
        delete_reviewers: "review assignments",
        delete_annotators: "annotator assignments",
        delete_ground_truths: "ground truths",
      };

      const objectType = objectMap[action.id] || action.title.toLowerCase().replace("delete ", "");
      dialogTitle = `Delete selected ${objectType}?`;

      // Convert to title case for button text
      const titleCaseObject = objectType
        .split(" ")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
      okButtonText = `Delete ${titleCaseObject}`;
    }

    if (destructive && !form) {
      // Use standardized warning message for simple delete actions
      const objectType = dialogTitle ? dialogTitle.replace("Delete selected ", "").replace("?", "") : "items";
      dialogText = `You are about to delete the selected ${objectType}.\n\nThis can't be undone.`;
    }

    openDialog({
      action,
      title: dialogTitle ? dialogTitle : destructive ? "Destructive action" : "Confirm action",
      text: dialogText,
      details,
      form,
      destructive,
      okText: okButtonText,
    });
  } else {
    store.invokeAction(action.id);
  }
};

export const ActionsButton = injector(
  observer(({ store, size, hasSelected, ...rest }) => {
    const menuRef = useRef();
    const selectedCount = store.currentView.selectedCount;
    const [isOpen, setIsOpen] = useState(false);
    const [actionDialog, setActionDialog] = useState(null);
    const closeActionDialog = useCallback(() => setActionDialog(null), []);

    // Use TanStack Query hook for fetching actions
    const {
      actions: serverActions,
      isLoading,
      isFetching,
    } = useActions({
      enabled: isOpen,
      projectId: store.SDK.projectId,
    });

    const actions = useMemo(() => {
      return [...store.availableActions, ...serverActions].filter((a) => !a.hidden).sort((a, b) => a.order - b.order);
    }, [store.availableActions, serverActions]);
    const actionButtons = actions.map((action) => (
      <ActionButton key={action.id} action={action} parentRef={menuRef} store={store} openDialog={setActionDialog} />
    ));

    return (
      <>
        <Dropdown.Trigger
          content={
            <Menu size="compact">
              {isLoading || isFetching ? (
                <Menu.Item data-testid="loading-actions" disabled>
                  Loading actions...
                </Menu.Item>
              ) : (
                actionButtons
              )}
            </Menu>
          }
          openUpwardForShortViewport={false}
          disabled={!hasSelected}
          onToggle={setIsOpen}
        >
          <Button
            size={size}
            variant="neutral"
            look="outlined"
            disabled={!hasSelected}
            trailing={<CaretDownIcon />}
            aria-label="Tasks Actions"
            data-testid="dm-actions-button"
            {...rest}
          >
            {selectedCount > 0 ? `${selectedCount} Task${selectedCount > 1 ? "s" : ""}` : "Actions"}
          </Button>
        </Dropdown.Trigger>
        {actionDialog && <ActionDialog {...actionDialog} store={store} onClose={closeActionDialog} />}
      </>
    );
  }),
);
