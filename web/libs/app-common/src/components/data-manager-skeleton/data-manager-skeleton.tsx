import { Skeleton, cnm } from "@humansignal/ui";
import type React from "react";
import styles from "./data-manager-skeleton.module.css";

const DENSITY_STORAGE_KEY = "dm:table:density";
const DENSITY_COMPACT = "compact";
const ROW_HEIGHT_COMFORTABLE = 70;
const ROW_HEIGHT_COMPACT = 50;

export interface SkeletonColumnSpec {
  id: string;
  width: number;
  kind?: "checkbox" | "id" | "text" | "date" | "avatars" | "badge" | "number" | "action";
  headerWidth?: number;
}

const DEFAULT_SHELL_COLUMNS: SkeletonColumnSpec[] = [
  { id: "select", width: 40, kind: "checkbox" },
  { id: "id", width: 88, kind: "id", headerWidth: 28 },
  { id: "data", width: 320, kind: "text", headerWidth: 64 },
  { id: "state", width: 150, kind: "badge", headerWidth: 74 },
  { id: "completed_at", width: 180, kind: "date", headerWidth: 96 },
  { id: "annotators", width: 150, kind: "avatars", headerWidth: 78 },
  { id: "total_annotations", width: 110, kind: "number", headerWidth: 64 },
  { id: "agreement", width: 110, kind: "number", headerWidth: 72 },
  { id: "show-source", width: 44, kind: "action" },
];

const TEXT_WIDTH_CYCLE = ["78%", "62%", "86%", "54%", "72%", "66%"];
const DATE_WIDTH_CYCLE = ["70%", "64%", "74%", "68%"];

export function readSavedDensityRowHeight(): number {
  try {
    return localStorage.getItem(DENSITY_STORAGE_KEY) === DENSITY_COMPACT ? ROW_HEIGHT_COMPACT : ROW_HEIGHT_COMFORTABLE;
  } catch {
    return ROW_HEIGHT_COMFORTABLE;
  }
}

export function inferSkeletonColumnKind(column: {
  id?: string;
  alias?: string;
  type?: string;
  original?: { alias?: string; type?: string };
}): SkeletonColumnSpec["kind"] {
  const id = String(column.id ?? "");
  const alias = String(column.alias ?? column.original?.alias ?? id.split(":").pop() ?? "");
  const colType = String(column.type ?? column.original?.type ?? "");

  if (id === "select") return "checkbox";
  if (id === "show-source") return "action";
  if (alias === "id" || alias === "inner_id") return "id";
  if (alias === "annotators" || alias === "reviewers" || alias === "updated_by" || alias === "comment_authors") {
    return "avatars";
  }
  if (alias === "state" || colType === "TaskState" || colType === "Boolean") return "badge";
  if (colType === "Datetime" || alias.endsWith("_at")) return "date";
  if (colType === "Number" || alias.startsWith("total_") || alias.includes("agreement")) return "number";
  return "text";
}

function SkeletonCellContent({ kind, rowIndex }: { kind: SkeletonColumnSpec["kind"]; rowIndex: number }) {
  switch (kind) {
    case "checkbox":
      return <Skeleton className="h-4 w-4 rounded-smaller" />;
    case "action":
      return <Skeleton className="h-5 w-5 rounded-smaller" />;
    case "id":
      return <Skeleton className="h-3.5 w-10 rounded-smaller" />;
    case "avatars":
      return (
        <div className={styles.avatarRow}>
          <Skeleton className="h-6 w-6 rounded-full" />
          {rowIndex % 2 === 0 && <Skeleton className="h-6 w-6 rounded-full" />}
        </div>
      );
    case "badge":
      return <Skeleton className="h-5 w-20 rounded-full" />;
    case "number":
      return <Skeleton className="h-3.5 w-11 rounded-smaller" />;
    case "date":
      return (
        <Skeleton
          className="h-3.5 rounded-smaller"
          style={{ width: DATE_WIDTH_CYCLE[rowIndex % DATE_WIDTH_CYCLE.length] }}
        />
      );
    default:
      return (
        <Skeleton
          className="h-3.5 rounded-smaller"
          style={{ width: TEXT_WIDTH_CYCLE[rowIndex % TEXT_WIDTH_CYCLE.length] }}
        />
      );
  }
}

export interface DataManagerTableRowSkeletonProps {
  columns?: SkeletonColumnSpec[];
  rowHeight?: number;
  rowIndex: number;
  style?: React.CSSProperties;
}

export const DataManagerTableRowSkeleton: React.FC<DataManagerTableRowSkeletonProps> = ({
  columns = DEFAULT_SHELL_COLUMNS,
  rowHeight = ROW_HEIGHT_COMFORTABLE,
  rowIndex,
  style,
}) => {
  const isAlternating = rowIndex % 2 === 1;

  return (
    <div
      className={cnm(styles.row, isAlternating && styles.rowEven)}
      style={{ height: rowHeight, ...style }}
      aria-hidden="true"
      data-testid="dm-skeleton-row"
    >
      {columns.map((col, colIndex) => {
        const isCentered = col.kind === "checkbox" || col.kind === "action";
        return (
          <div
            key={`${col.id}-${colIndex}`}
            className={cnm(styles.cell, isCentered && styles.cellCenter)}
            style={{ width: col.width, minWidth: col.width }}
          >
            <SkeletonCellContent kind={col.kind} rowIndex={rowIndex + colIndex} />
          </div>
        );
      })}
    </div>
  );
};

export interface DataManagerTableRowsSkeletonProps {
  columns?: SkeletonColumnSpec[];
  rowCount?: number;
  rowHeight?: number;
  startIndex?: number;
  showHeader?: boolean;
  label?: string;
}

export const DataManagerTableRowsSkeleton: React.FC<DataManagerTableRowsSkeletonProps> = ({
  columns = DEFAULT_SHELL_COLUMNS,
  rowCount = 10,
  rowHeight,
  startIndex = 0,
  showHeader = false,
  label = "Loading tasks",
}) => {
  const resolvedRowHeight = rowHeight ?? readSavedDensityRowHeight();

  return (
    <div className={styles.tableBody} role="status" aria-label={label} data-testid="dm-table-rows-skeleton">
      {showHeader && (
        <div className={styles.tableHeader} aria-hidden="true">
          {columns.map((col, colIndex) => {
            const isCentered = col.kind === "checkbox" || col.kind === "action";
            return (
              <div
                key={`hdr-${col.id}-${colIndex}`}
                className={cnm(styles.cell, isCentered && styles.cellCenter)}
                style={{ width: col.width, minWidth: col.width }}
              >
                {col.kind === "checkbox" ? (
                  <Skeleton className="h-4 w-4 rounded-smaller" />
                ) : col.kind === "action" ? null : (
                  <Skeleton
                    className="h-3.5 rounded-smaller"
                    style={{ width: col.headerWidth ?? Math.min(96, Math.max(40, col.width * 0.45)) }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
      {Array.from({ length: rowCount }, (_, i) => (
        <DataManagerTableRowSkeleton
          key={`skel-row-${startIndex + i}`}
          columns={columns}
          rowHeight={resolvedRowHeight}
          rowIndex={startIndex + i}
        />
      ))}
    </div>
  );
};

export interface DataManagerGridSkeletonProps {
  columnCount?: number;
  cardCount?: number;
  label?: string;
}

export const DataManagerGridSkeleton: React.FC<DataManagerGridSkeletonProps> = ({
  columnCount = 4,
  cardCount = 8,
  label = "Loading grid tasks",
}) => {
  const safeColumns = Math.max(1, Math.min(10, columnCount));

  return (
    <div
      className={styles.gridBody}
      style={{ gridTemplateColumns: `repeat(${safeColumns}, minmax(0, 1fr))` }}
      role="status"
      aria-label={label}
      data-testid="dm-grid-skeleton"
    >
      {Array.from({ length: cardCount }, (_, idx) => (
        <div key={`grid-skel-${idx}`} className={styles.gridCard} aria-hidden="true">
          <div className={styles.gridCardHeader}>
            <Skeleton className="h-4 w-12 rounded-smaller" />
            <Skeleton className="h-4 w-4 rounded-smaller" />
          </div>
          <Skeleton className="h-36 w-full rounded-smaller" />
          <Skeleton className="h-3.5 w-3/4 rounded-smaller" />
          <Skeleton className="h-3.5 w-1/2 rounded-smaller" />
        </div>
      ))}
    </div>
  );
};

export interface DataManagerShellSkeletonProps {
  rowCount?: number;
  label?: string;
}

/**
 * Full progressive Data Manager chrome skeleton matching the exact 36px tab strip,
 * 56px toolbar, 43px table header, and density-matched zebra rows so navigating into
 * Data Manager never flashes blank screens or full-page spinners.
 */
export const DataManagerShellSkeleton: React.FC<DataManagerShellSkeletonProps> = ({
  rowCount = 10,
  label = "Loading Data Manager",
}) => {
  return (
    <div className={styles.shell} role="status" aria-label={label} data-testid="dm-shell-skeleton">
      {/* 36px Tabs bar */}
      <div className={styles.tabBar} aria-hidden="true">
        <div className={styles.tabGroup}>
          <div className={styles.tabActive}>
            <Skeleton className="h-3.5 w-20 rounded-smaller" />
          </div>
          <div className={styles.tabInactive}>
            <Skeleton className="h-3.5 w-16 rounded-smaller" />
          </div>
        </div>
        <div className={styles.summaryGroup}>
          <Skeleton className="h-3 w-20 rounded-smaller" />
          <Skeleton className="h-3 w-24 rounded-smaller" />
        </div>
      </div>

      {/* 56px Toolbar */}
      <div className={styles.toolbar} aria-hidden="true">
        <div className={styles.toolbarSection}>
          <Skeleton className="h-8 w-24 rounded-smaller" />
          <Skeleton className="h-8 w-24 rounded-smaller" />
          <Skeleton className="h-8 w-20 rounded-smaller" />
          <Skeleton className="h-8 w-28 rounded-smaller" />
        </div>
        <div className={styles.toolbarSection}>
          <Skeleton className="h-8 w-8 rounded-smaller" />
          <Skeleton className="h-8 w-20 rounded-smaller" />
          <Skeleton className="h-8 w-24 rounded-smaller" />
          <Skeleton className="h-8 w-32 rounded-smaller" />
        </div>
      </div>

      {/* 43px Header + density-matched rows */}
      <DataManagerTableRowsSkeleton
        columns={DEFAULT_SHELL_COLUMNS}
        rowCount={rowCount}
        showHeader={true}
        label={label}
      />
    </div>
  );
};

export const DataManagerInlineProgressBar: React.FC<{ active: boolean; label?: string }> = ({
  active,
  label = "Updating tasks",
}) => {
  if (!active) return null;
  return (
    <div className={styles.progressTrack} role="progressbar" aria-label={label} data-testid="dm-inline-progress">
      <div className={styles.progressBar} />
    </div>
  );
};
