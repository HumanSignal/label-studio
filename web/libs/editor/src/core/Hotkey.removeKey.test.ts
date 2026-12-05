import { fireEvent } from "@testing-library/react";
import { Hotkey } from "./Hotkey";

describe("Hotkey.removeKey", () => {
  afterEach(() => {
    Hotkey.unbindAll();
  });

  it("fires a key until it is removed", () => {
    const hotkeys = Hotkey("RemoveKeyFires");
    const handler = mock();

    hotkeys.addKey("R", handler);
    fireEvent.keyDown(document.body, { keyCode: 82 });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("removes the stored handler of a key added in upper case", () => {
    const toolbar = Hotkey("RemoveKeyToolbar");
    const other = Hotkey("RemoveKeyOther");
    const toolbarHandler = mock();

    toolbar.addKey("R", toolbarHandler);
    toolbar.removeKey("R");

    // removeKey() rebinds the handlers other namespaces still have stored for the key,
    // so a handler left behind by the first removeKey() would fire again
    other.addKey("r", mock());
    other.removeKey("r");
    fireEvent.keyDown(document.body, { keyCode: 82 });

    expect(toolbarHandler).not.toHaveBeenCalled();
  });

  it("removes a key added under an alias", () => {
    const hotkeys = Hotkey("RemoveKeyAlias");
    const handler = mock();

    hotkeys.addKey("ctrl+plus", handler);
    hotkeys.removeKey("ctrl+plus");
    fireEvent.keyDown(document.body, { keyCode: 187, ctrlKey: true });

    expect(handler).not.toHaveBeenCalled();
  });
});
