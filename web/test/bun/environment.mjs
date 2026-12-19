export function environmentFor(file) {
  const pure =
    file.startsWith("tools/") ||
    /^libs\/core\/src\/lib\/utils\/(debounce|lodash-replacements|string|validation-errors|parseLocationSearch)\.test\.ts$/.test(
      file,
    );

  return pure ? "node" : file.startsWith("libs/editor/") ? "editor" : "dom";
}
