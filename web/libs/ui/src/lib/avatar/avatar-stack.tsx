import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type RefObject,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { userDisplayName } from "@humansignal/core/lib/utils/helpers";
import { Button } from "../button/button";
import { Select } from "../select/select";
import { Skeleton } from "../skeleton/skeleton";
import { Typography } from "../typography/typography";
import { AVATAR_SIZES, Avatar, type AvatarProps, type AvatarSize } from "./avatar";
import "./avatar-stack.prefix.css";

export type AvatarStackUser = { id: string | number; [key: string]: unknown };

export interface AvatarStackProps {
  users: AvatarStackUser[];
  /** The total when `users` is a partial list; defaults to `users.length`. */
  count?: number;
  /** Avatars drawn before the +N tile takes a slot (default 4). `auto` draws as many as the container's width holds. */
  max?: number | "auto";
  /** The +N tile does not take one of the `max` slots. */
  inclusive?: boolean;
  /** Overlapping avatars with a ring between them; otherwise they sit side by side. */
  overlap?: boolean;
  /** Ring colour between overlapping avatars; defaults to the page background. */
  overlayColor?: string | null;
  /** Avatar size for every avatar and the +N tile (default medium). */
  size?: AvatarSize;
  showUsernameTooltip?: boolean;
  showUsername?: boolean;
  useRandomBackground?: boolean;
  /** Props for every avatar (style, badge…); `getAvatarProps` wins per avatar. */
  avatarProps?: Partial<AvatarProps>;
  getAvatarProps?: (user: AvatarStackUser, index: number) => Partial<AvatarProps> | undefined;
  /** Makes every avatar a button. */
  onAvatarClick?: (user: AvatarStackUser, index: number, event: MouseEvent<HTMLElement>) => void;
  /** What the +N tile does: nothing, or open the list of everyone. */
  overflow?: "tile" | "list";
  onOverflowClick?: () => void;
  /** Everyone, when `users` is a partial list: called once, the first time the list opens. */
  loadUsers?: () => Promise<AvatarStackUser[]>;
  /** The list gets a search field from this many rows (default 8). */
  searchFrom?: number;
  /** Copy for the list total, e.g. "12 members". */
  countLabel?: (count: number) => string;
  className?: string;
  /** Replaces the class of every slot, for automation that matches another class attribute exactly. */
  itemClassName?: string;
  style?: CSSProperties;
  "data-testid"?: string;
}

const DEFAULT_MAX = 4;
const DEFAULT_SEARCH_FROM = 8;
const FALLBACK_GAP_PX = 4;
const LOADING_ROWS = 3;
const defaultCountLabel = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

type FullList = { status: "idle" | "loading" | "failed" | "loaded"; users: AvatarStackUser[] | null };

type OverflowListProps = {
  trigger: ReactElement;
  users: AvatarStackUser[];
  total: number;
  searchFrom: number;
  countLabel: (count: number) => string;
  useRandomBackground?: boolean;
  getAvatarProps?: AvatarStackProps["getAvatarProps"];
  full: FullList;
  onLoad?: () => void;
};

type PersonOption = { value: string; label: string; user: AvatarStackUser; index: number };

const matchesName = (option: PersonOption, query: string) =>
  option.label.toLowerCase().includes(query.trim().toLowerCase());

/** The list of everyone behind the +N tile: a Select that shows its rows to read, opened by the tile. */
const OverflowList = ({
  trigger,
  users: partial,
  total,
  searchFrom,
  countLabel,
  useRandomBackground,
  getAvatarProps,
  full,
  onLoad,
}: OverflowListProps) => {
  const [query, setQuery] = useState("");
  const users = full.users ?? partial;
  const options = useMemo<PersonOption[]>(
    () => users.map((user, index) => ({ value: `${user.id}-${index}`, label: userDisplayName(user), user, index })),
    [users],
  );
  const searching = query.trim() !== "";
  const hidden = total - users.length;
  const loading = full.status === "loading";
  const failed = full.status === "failed";

  const Row = useCallback(
    ({ option }: { option: PersonOption }) => {
      const { faded, badge } = getAvatarProps?.(option.user, option.index) ?? {};
      return (
        <span className="lsf-avatar-stack-list__row">
          <Avatar
            user={option.user}
            size="small"
            useRandomBackground={useRandomBackground}
            faded={faded}
            badge={badge}
          />
          <span className="lsf-avatar-stack-list__name" title={option.label}>
            {option.label}
          </span>
        </span>
      );
    },
    [getAvatarProps, useRandomBackground],
  );

  const footer = loading ? (
    <div className="lsf-avatar-stack-list__loading" data-testid="avatar-stack-list-loading">
      {Array.from({ length: Math.min(hidden, LOADING_ROWS) }, (_, index) => (
        <Skeleton key={index} className="h-5 w-full" />
      ))}
    </div>
  ) : failed ? (
    <div className="lsf-avatar-stack-list__more" role="alert">
      <Typography size="small">Could not load everyone.</Typography>
      <Button size="smaller" look="outlined" variant="neutral" onClick={onLoad}>
        Try again
      </Button>
    </div>
  ) : !searching && hidden > 0 ? (
    <Typography size="small" className="lsf-avatar-stack-list__more">
      +{hidden} more
    </Typography>
  ) : null;

  return (
    <Select
      readOnly="display"
      trigger={trigger}
      options={options as any[]}
      optionRenderer={Row as any}
      searchable={users.length > searchFrom}
      searchPlaceholder="Search"
      searchTestId="avatar-stack-search"
      searchFilter={matchesName}
      onSearch={setQuery}
      listMeta={
        searching ? `${options.filter((option) => matchesName(option, query)).length} of ${total}` : countLabel(total)
      }
      emptyLabel="No one matches"
      footer={footer}
      // A partial list asks for the rest the moment it opens.
      onOpen={() => {
        if (full.status === "idle" && hidden > 0) onLoad?.();
      }}
      align="start"
      contentClassName="lsf-avatar-stack-list"
      contentProps={{ "aria-busy": loading || undefined }}
    />
  );
};

/**
 * How many slots of `slot` px fit in the element, or null while its width is unknown (first paint, jsdom, hidden).
 * The step between slots is read from the first two, so it follows the gap and the overlap.
 */
function useSlotsThatFit(ref: RefObject<HTMLElement>, enabled: boolean, slot: number): number | null {
  const [slots, setSlots] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!enabled || !element) {
      setSlots(null);
      return;
    }
    const measure = () => {
      const available = element.clientWidth;
      if (!available) return setSlots(null);
      const [first, second] = Array.from(element.children) as HTMLElement[];
      const measured = first && second ? second.offsetLeft - first.offsetLeft : 0;
      const gap = Number.parseFloat(getComputedStyle(element).columnGap);
      const step = measured > 0 ? measured : slot + (Number.isFinite(gap) ? gap : FALLBACK_GAP_PX);
      setSlots(Math.max(1, Math.floor((available - slot) / step) + 1));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, enabled, slot]);

  return slots;
}

/**
 * A row of avatars with a +N tile once there are more people than fit. The list may be partial
 * (`count` carries the total); the tile can do nothing, call back, or open the list of everyone, which
 * `loadUsers` completes when it is partial.
 */
export const AvatarStack = forwardRef<HTMLDivElement, AvatarStackProps>(
  (
    {
      users,
      count,
      max: maxProp = DEFAULT_MAX,
      inclusive = false,
      overlap = false,
      overlayColor,
      size,
      showUsernameTooltip = false,
      showUsername = false,
      useRandomBackground = false,
      avatarProps,
      getAvatarProps,
      overflow = "tile",
      onOverflowClick,
      onAvatarClick,
      loadUsers,
      itemClassName,
      searchFrom = DEFAULT_SEARCH_FROM,
      countLabel = defaultCountLabel,
      className,
      style,
      "data-testid": dataTestId,
    },
    ref,
  ) => {
    const rootRef = useRef<HTMLDivElement>(null);
    useImperativeHandle(ref, () => rootRef.current as HTMLDivElement);
    const auto = maxProp === "auto";
    const total = Math.max(count ?? users.length, users.length);
    // An empty stack draws nothing, so there is nothing to measure until someone is in it.
    const slots = useSlotsThatFit(rootRef, auto && total > 0, AVATAR_SIZES[size ?? "medium"] ?? AVATAR_SIZES.medium);

    const [full, setFull] = useState<FullList>({ status: "idle", users: null });
    const request = useRef(0);
    // A different total is a different list: what was loaded, or is loading, for the old one no longer stands.
    useEffect(() => {
      request.current += 1;
      setFull({ status: "idle", users: null });
    }, [total]);
    const load = useCallback(() => {
      if (!loadUsers) return;
      const mine = ++request.current;
      const current = () => request.current === mine;
      setFull((state) => ({ ...state, status: "loading" }));
      loadUsers().then(
        (everyone) => current() && setFull({ status: "loaded", users: everyone }),
        () => current() && setFull((state) => ({ ...state, status: "failed" })),
      );
    }, [loadUsers]);

    if (total === 0) return null;

    // Unmeasured, an auto stack shows what it has; measured, every slot counts and the tile takes the last.
    const max = auto ? (slots ?? Math.max(users.length, 1)) : maxProp;
    const tooMuch = total > max || total > users.length;
    const toDisplay = Math.max(auto ? 1 : 0, Math.min(users.length, max - (inclusive ? 0 : 1)));
    const shown = users.slice(0, tooMuch ? toDisplay : max);
    const rest = total - shown.length;

    const itemClass = itemClassName ?? "lsf-userpics__userpic";
    const stackStyle = overlayColor ? ({ ...style, "--avatar-stack-ring": overlayColor } as CSSProperties) : style;

    const tile = <Avatar addCount={`+${rest}`} size={size} useRandomBackground={false} {...avatarProps} />;
    const tileLabel = `Show all ${total} people`;
    const tileStyle = { "--avatar-stack-layer": 1 } as CSSProperties;
    const tileButton = (
      <button type="button" className="lsf-avatar-stack-tile-button" aria-label={tileLabel} onClick={onOverflowClick}>
        {tile}
      </button>
    );
    const overflowTile = (
      <div
        className={itemClass}
        style={tileStyle}
        data-avatar-stack-item=""
        data-overflow=""
        data-testid="avatar-stack-overflow"
      >
        {overflow === "list" ? (
          <OverflowList
            trigger={tileButton}
            users={users}
            total={total}
            searchFrom={searchFrom}
            countLabel={countLabel}
            useRandomBackground={useRandomBackground}
            getAvatarProps={getAvatarProps}
            full={full}
            onLoad={loadUsers ? load : undefined}
          />
        ) : onOverflowClick ? (
          tileButton
        ) : (
          tile
        )}
      </div>
    );

    return (
      <div
        ref={rootRef}
        className={["lsf-userpics", overlap && "lsf-userpics_overlay", className].filter(Boolean).join(" ")}
        data-avatar-stack=""
        data-fit={auto ? "" : undefined}
        style={stackStyle}
        data-testid={dataTestId}
      >
        {shown.map((user, index) => {
          const press = onAvatarClick
            ? {
                role: "button",
                tabIndex: 0,
                "aria-label": userDisplayName(user),
                onClick: (event: MouseEvent<HTMLElement>) => onAvatarClick(user, index, event),
                onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  event.currentTarget.click();
                },
              }
            : null;
          return (
            <div
              key={`${user.id}-${index}`}
              className={itemClass}
              data-avatar-stack-item=""
              style={{ "--avatar-stack-layer": shown.length + 2 - index } as CSSProperties}
              {...press}
            >
              <Avatar
                user={user}
                size={size}
                showUsernameTooltip={showUsernameTooltip}
                showUsername={showUsername}
                useRandomBackground={useRandomBackground}
                {...avatarProps}
                {...getAvatarProps?.(user, index)}
              />
            </div>
          );
        })}
        {tooMuch && overflowTile}
      </div>
    );
  },
);

AvatarStack.displayName = "AvatarStack";
