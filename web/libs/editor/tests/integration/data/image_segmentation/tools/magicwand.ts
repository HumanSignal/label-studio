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
