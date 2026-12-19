export const imageWithRectanglesConfig = `<View>
 <Image name="image" value="$image" />
 <Rectangle name="rect" toName="image" />
</View>`;

export const imageWithBrushConfig = `<View>
    <Image name="image" value="$image" />
    <Brush name="brush" toName="image" />
</View>`;

export const imageWithBothToolsConfig = `<View>
    <Image name="image" value="$image" />
    <Rectangle name="rect" toName="image" />
    <Brush name="brush" toName="image" />
</View>`;

export const imageData = {
  image: "/public/files/images/nick-owuor-unsplash.jpg",
};
