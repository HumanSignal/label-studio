import { useMemo } from "react";
import { AvatarStack } from "@humansignal/ui";
import { cn } from "../../../utils/bem";
import { keepOverflowClickInCell } from "../avatarStackCell";
import "./PaymentStatus.prefix.css";

// When one user has multiple line-level statuses, this order picks the most advanced for the badge.
const STATUS_PRIORITY = ["approved", "in_payout", "paid", "excluded"];

// Maps API status strings to the avatar badge colour and its label.
// UI naming: the API status key stays "approved", but the user-facing label is "Ready for
// payment" — the payments "approve" wording was renamed in the UI only, to disambiguate it from
// review-approve and batch-approve. Keep the "approved" key (it's the value the API sends).
const STATUS_CONFIG = {
  approved: { variant: "mango", label: "Ready for payment" },
  in_payout: { variant: "grape", label: "In batch" },
  paid: { variant: "kiwi", label: "Paid" },
  excluded: { variant: "sand", label: "Excluded" },
};

// Show a bounded number of distinct payees per cell so wide tasks stay readable in the grid.
const MAX_VISIBLE = 4;

const statusCN = cn("payment-status");

// Collapse multiple payment line items into one object per workforce user for stacked userpics.
function groupByUser(items) {
  const map = new Map();
  for (const item of items) {
    const uid = item.user_id;
    if (!map.has(uid)) {
      map.set(uid, {
        user_id: uid,
        email: item.email,
        username: item.username,
        first_name: item.first_name,
        last_name: item.last_name,
        avatar: item.avatar,
        statuses: new Set(),
        workTypes: new Set(),
      });
    }
    const entry = map.get(uid);
    entry.statuses.add(item.status);
    entry.workTypes.add(item.work_type);
  }
  return Array.from(map.values());
}

// Surfaces the dominant lifecycle state in the corner badge when a user has mixed rows.
function pickDisplayStatus(statuses) {
  for (const s of STATUS_PRIORITY) {
    if (statuses.has(s)) return s;
  }
  return STATUS_PRIORITY[0];
}

export const payeeName = (group) =>
  [group.first_name, group.last_name].filter(Boolean).join(" ") ||
  group.username ||
  group.email ||
  `User ${group.user_id}`;

const describeGroup = (group) => {
  const roles = Array.from(group.workTypes)
    .map((w) => (w === "annotation" ? "Annotator" : "Reviewer"))
    .join(", ");
  const allStatuses = Array.from(group.statuses)
    .map((s) => STATUS_CONFIG[s]?.label || s)
    .join(", ");
  // The name leads the tooltip; this follows it: identity, roles, and every status on the underlying items.
  return `${group.email ? `(${group.email}) ` : ""}— ${roles} · ${allStatuses}`;
};

const getAvatarProps = ({ group }) => {
  const cfg = STATUS_CONFIG[pickDisplayStatus(group.statuses)] || STATUS_CONFIG.approved;
  return { badge: { variant: cfg.variant, label: cfg.label, description: describeGroup(group) } };
};

// Data Manager cell: shows who is on the payment track for this task and at what lifecycle stage.
export const PaymentStatus = (cell) => {
  const { value } = cell;

  const users = useMemo(
    () =>
      groupByUser(Array.isArray(value) ? value : []).map((group) => ({
        id: group.user_id,
        email: group.email,
        username: group.username,
        displayName: payeeName(group),
        first_name: group.first_name,
        last_name: group.last_name,
        avatar: group.avatar,
        group,
      })),
    [value],
  );

  // No payment rows yet—hide the column chrome so non-pay tasks stay clean.
  if (users.length === 0) return null;

  return (
    <div className={statusCN.toClassName()} onClick={keepOverflowClickInCell}>
      {/* +N opens every payee without expanding the column width. */}
      <AvatarStack
        users={users}
        max={MAX_VISIBLE}
        inclusive
        size="large"
        overflow="list"
        showUsernameTooltip
        itemClassName={statusCN.elem("item").toClassName()}
        getAvatarProps={getAvatarProps}
      />
    </div>
  );
};
