import { inject } from "mobx-react";
import { useCallback, useMemo } from "react";
import { useSDK } from "../../../providers/SDKProvider";
import { cn } from "../../../utils/bem";
import { isDefined } from "../../../utils/utils";
import { Space } from "../../Common/Space/Space";
import { CheckIcon, XIcon } from "@humansignal/icons";
import { Avatar, AvatarStack } from "@humansignal/ui";
import { Common } from "../../Filters/types";
import { keepOverflowClickInCell } from "../avatarStackCell";
import "./Annotators.prefix.css";
import { UserSelect } from "../../Common/UserSelect";

export const REVIEW_BADGES = {
  accepted: { variant: "kale", icon: <CheckIcon weight="bold" />, label: "Accepted review" },
  rejected: { variant: "persimmon", icon: <XIcon weight="bold" />, label: "Rejected review" },
  fixed: { variant: "grape", icon: <CheckIcon weight="bold" />, label: "Fixed review" },
};

const COUNT_FIELDS = {
  annotators: "annotators_count",
  reviewers: "reviewers_count",
  comment_authors: "comment_authors_count",
};

const USER_FIELDS = ["firstName", "lastName", "first_name", "last_name", "username", "email", "avatar", "initials"];

/** A cell entry or an API entry as a person of the stack; `entry` keeps what the cell was given. */
export const toStackUser = (entry) => {
  const user = entry.user ?? entry;
  const person = { id: user.id ?? entry.user_id, entry };
  for (const field of USER_FIELDS) if (isDefined(user[field])) person[field] = user[field];
  const name = user.fullName || [user.firstName, user.lastName].filter(Boolean).join(" ");
  if (name) person.displayName = name;
  return person;
};

export const Annotators = (cell) => {
  const { value, column, original: task } = cell;
  const sdk = useSDK();
  const isEnterprise = window.APP_SETTINGS.billing?.enterprise;
  const suppressStats = column.alias === "comment_authors";

  const users = useMemo(() => Array.from(value ?? []).map(toStackUser), [value]);
  const count = Math.max(task?.[COUNT_FIELDS[column.alias]] ?? 0, users.length);

  const getAvatarProps = useCallback(
    ({ entry }) => {
      const { annotated, reviewed, review } = entry;
      const faded =
        (isDefined(annotated) && annotated === false) || (isDefined(reviewed) && reviewed === false && isEnterprise);
      return { faded, badge: review ? REVIEW_BADGES[review] : null };
    },
    [isEnterprise],
  );

  const onAvatarClick = useCallback(
    ({ entry }, _index, event) => {
      event.preventDefault();
      event.stopPropagation();
      sdk.invoke("userCellClick", event, column.alias, task, entry.user ?? entry, suppressStats);
    },
    [sdk, column.alias, task, suppressStats],
  );

  // The host knows how to fetch everyone behind a partial list; without it the list shows what the cell has.
  const canLoadAll = sdk.hasHandler?.("userCellLoadAll");
  const loadUsers = useCallback(
    () =>
      new Promise((resolve, reject) => sdk.invoke("userCellLoadAll", column.alias, task, resolve, reject)).then(
        (entries) => entries.map(toStackUser),
      ),
    [sdk, column.alias, task],
  );

  return (
    <div className={cn("annotators").toClassName()} onClick={keepOverflowClickInCell}>
      <AvatarStack
        users={users}
        count={count}
        max="auto"
        size="large"
        overflow="list"
        showUsernameTooltip
        itemClassName={cn("annotators").elem("item").toClassName()}
        getAvatarProps={getAvatarProps}
        onAvatarClick={onAvatarClick}
        loadUsers={canLoadAll ? loadUsers : undefined}
      />
    </div>
  );
};

const UsersInjector = inject(({ store }) => {
  return {
    users: store.users,
  };
});

Annotators.filterItems = (items) => {
  return items.filter((userId) => {
    const user = DM.usersMap.get(userId);
    return !(user?.firstName === "Deleted" && user?.lastName?.startsWith("User"));
  });
};

Annotators.FilterItem = UsersInjector(({ item }) => {
  const user = DM.usersMap.get(item);

  return user ? (
    <Space size="small">
      <Avatar user={user} size="smaller" key={`user-${item}`} />
      {user.displayName}
    </Space>
  ) : null;
});

Annotators.searchFilter = (option, queryString) => {
  const user = DM.usersMap.get(option?.value);
  if (!user) {
    // Fallback to searching by ID if user not found
    return option?.value?.toString().toLowerCase().includes(queryString.toLowerCase());
  }

  return (
    user.id?.toString().toLowerCase().includes(queryString.toLowerCase()) ||
    user.email.toLowerCase().includes(queryString.toLowerCase()) ||
    user.displayName.toLowerCase().includes(queryString.toLowerCase())
  );
};

const USER_LIST_OPERATORS = [
  {
    key: "contains",
    label: "contains",
    valueType: "list",
    input: (props) => <UserSelect {...props} />,
  },
  {
    key: "not_contains",
    label: "not contains",
    valueType: "list",
    input: (props) => <UserSelect {...props} />,
  },
];

Annotators.filterable = true;
Annotators.customOperators = [...USER_LIST_OPERATORS, ...Common];

/**
 * Filter-only column for cancelled annotations by a specific annotator (FIT-2435).
 * Same user-select UX as Annotators, but without "is empty" (unsupported / 500s).
 */
export const SkippedByAnnotator = (cell) => Annotators(cell);
SkippedByAnnotator.filterItems = Annotators.filterItems;
SkippedByAnnotator.FilterItem = Annotators.FilterItem;
SkippedByAnnotator.searchFilter = Annotators.searchFilter;
SkippedByAnnotator.filterable = true;
SkippedByAnnotator.customOperators = [...USER_LIST_OPERATORS];
