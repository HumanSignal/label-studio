/** A click on the +N tile or inside its list stays in the cell: it must not open the task of the row. */
export const keepOverflowClickInCell = (event) => {
  if (!event.target.closest?.("[data-overflow], .lsf-avatar-stack-list")) return;
  event.preventDefault();
  event.stopPropagation();
};
