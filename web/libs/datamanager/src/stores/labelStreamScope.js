/**
 * The Data Manager params a label stream sends with next_task: which tasks the stream covers.
 *
 * - "Label All Tasks" (mode "all") ignores the tab's filters unless every filtered row is selected; with no
 *   selection it sends nothing, and the backend samples the whole project queue.
 * - "Label Tasks As Displayed" (mode "filtered") is defined by the tab's filters and ordering, not checkboxes.
 *
 * The stream's history is read with the same params (FIT-3976), so "previous" stays inside the stream.
 *
 * @param {{ ordering?: string[], selectedItems?: object, filters?: object, columnsDisplayType?: object }} params
 *   the tab's params
 * @param {string | null} labelStreamMode "all" | "filtered" (localStorage `dm:labelstream:mode`)
 * @returns {object} a copy of `params` without the ones this stream does not use
 */
export function labelStreamScopeParams(params, labelStreamMode) {
  const scope = { ...params };
  const isSelectAll = scope.selectedItems?.all === true;

  if (labelStreamMode === "all" && !isSelectAll) {
    delete scope.filters;

    if (scope.selectedItems?.all === false && (scope.selectedItems.included?.length ?? 0) === 0) {
      delete scope.selectedItems;
      delete scope.ordering;
      // the display types only say how to order, so they go with the ordering
      delete scope.columnsDisplayType;
    }
  } else if (labelStreamMode === "filtered") {
    delete scope.selectedItems;
  }

  return scope;
}
