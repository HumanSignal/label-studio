import clsx from "clsx";
import { valueToPreview } from "../CellViews/StringCell";

export const TextDataGroup = ({ value, hasImage }) => {
  const output = valueToPreview(value);
  const style = {
    height: hasImage ? TextDataGroup.height : "auto",
  };

  return (
    <div
      style={style}
      title={output}
      className={clsx("p-tight", {
        "text-wrap leading-normal": !hasImage,
        "text-nowrap": hasImage,
      })}
    >
      {output}
    </div>
  );
};

TextDataGroup.height = 32;
