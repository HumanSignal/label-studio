export const magicWandConfig = `
<View>
  <Labels name="labels" toName="image">
    <Label hotkey="1" value="Cloud" background="#1b32de" />
    <Label hotkey="2" value="Shadow" background="#1EAE3B" />
  </Labels>
  <MagicWand name="magicwand" toName="image" />
  <Image name="image" value="$image" zoomControl="true" zoom="true" />
</View>
`;

export const magicWandData = {
  // Use a compact bundled 768x512 image instead of the 3000x2860 (8.6MP) satellite tile
  // so MagicWand flood-fill + RLE encoding under Istanbul coverage stays fast and deterministic.
  image: "/public/files/images/00133643bbf063a9.jpg",
};

/** A smaller picture than the viewer, so the alignment leaves whitespace beside it. */
export const magicWandConfigAligned = (horizontalAlignment: "center" | "right") => `
<View>
  <Labels name="labels" toName="image">
    <Label hotkey="1" value="Cloud" background="#1b32de" />
  </Labels>
  <MagicWand name="magicwand" toName="image" />
  <Image name="image" value="$image" zoomControl="true" zoom="true" maxHeight="300px"
    horizontalAlignment="${horizontalAlignment}" />
</View>
`;

export const GRID = { width: 1200, height: 800, cell: 100 };

/**
 * A grid of flat cells separated by thick black lines, so a magic wand click fills exactly the clicked cell.
 * Drawn here rather than stored as a fixture so the geometry the tests rely on is visible in one place.
 */
export const gridImageDataURL = () => {
  const canvas = document.createElement("canvas");
  canvas.width = GRID.width;
  canvas.height = GRID.height;
  const ctx = canvas.getContext("2d");

  if (!ctx) throw new Error("Canvas context is required to draw the grid image");
  ctx.fillStyle = "#c8d2f0";
  ctx.fillRect(0, 0, GRID.width, GRID.height);
  ctx.fillStyle = "#000000";
  for (let x = 0; x <= GRID.width; x += GRID.cell) ctx.fillRect(x - 3, 0, 6, GRID.height);
  for (let y = 0; y <= GRID.height; y += GRID.cell) ctx.fillRect(0, y - 3, GRID.width, 6);
  return canvas.toDataURL("image/png");
};
