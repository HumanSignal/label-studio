/**
 * Unit tests for AppStore (stores/AppStore.js).
 * Target: coverage parity 56.44%.
 */
if (typeof globalThis.structuredClone === "undefined") {
  globalThis.structuredClone = (obj) => JSON.parse(JSON.stringify(obj));
}

mockModule("keymaster", () => {
  let scope = "all";
  const keymaster = () => {};
  keymaster.unbind = () => {};
  keymaster.setScope = (nextScope) => {
    scope = nextScope ?? scope;
  };
  keymaster.getScope = () => scope;
  return { __esModule: true, default: keymaster };
});

const HOTKEY_MODULE_ABS = require.resolve("../../core/Hotkey");
const HOTKEY_MODULE_URL = require("node:url").pathToFileURL(HOTKEY_MODULE_ABS).href;
const UNIQUE_MODULE_ABS = require.resolve("../../utils/unique");
const UNIQUE_MODULE_URL = require("node:url").pathToFileURL(UNIQUE_MODULE_ABS).href;
const HELPERS_MODULE_ABS = require.resolve("../../core/Helpers");
const HELPERS_MODULE_URL = require("node:url").pathToFileURL(HELPERS_MODULE_ABS).href;
const hotkeyMockFactory = () => {
  const keymapModule = require("../../core/settings/keymap.json");
  const keymap = structuredClone(keymapModule.default ?? keymapModule ?? {});
  const mockHotkey = {
    unbindAll: mock(),
    addNamed: mock(),
    removeNamed: mock(),
    overwriteNamed: mock(),
    hasName: mock(() => true),
    hasKeyByName: mock(() => false),
  };
  const HotkeyFn = () => mockHotkey;
  HotkeyFn.setScope = mock();
  HotkeyFn.DEFAULT_SCOPE = "default";
  HotkeyFn.keymap = keymap;
  HotkeyFn.namespaces = mock(() => ({}));
  HotkeyFn.unbindAll = mock();
  return {
    __esModule: true,
    __skipMerge: true,
    Hotkey: HotkeyFn,
    default: {
      DEFAULT_SCOPE: HotkeyFn.DEFAULT_SCOPE,
      Hotkey: HotkeyFn,
    },
    unbindAll: mock(),
  };
};
mockModule("../../core/Hotkey", hotkeyMockFactory);
mockModule("../core/Hotkey", hotkeyMockFactory);
mockModule(HOTKEY_MODULE_ABS, hotkeyMockFactory);
mockModule(HOTKEY_MODULE_URL, hotkeyMockFactory);

const uniqueActualFactory = () => {
  const actual = requireActual("../../utils/unique");
  return {
    __esModule: true,
    __skipMerge: true,
    ...(actual ?? {}),
    default: actual?.default ?? actual,
  };
};
mockModule("../../utils/unique", uniqueActualFactory);
mockModule("../utils/unique", uniqueActualFactory);
mockModule(UNIQUE_MODULE_ABS, uniqueActualFactory);
mockModule(UNIQUE_MODULE_URL, uniqueActualFactory);

const helpersActualFactory = () => {
  const actual = requireActual("../../core/Helpers");
  return {
    __esModule: true,
    __skipMerge: true,
    ...(actual ?? {}),
    default: actual?.default ?? actual,
  };
};
mockModule("../../core/Helpers", helpersActualFactory);
mockModule("../core/Helpers", helpersActualFactory);
mockModule(HELPERS_MODULE_ABS, helpersActualFactory);
mockModule(HELPERS_MODULE_URL, helpersActualFactory);

const mockInvoke = mock();
const mockInvokeFirst = mock();
const mockHasEvent = mock(() => false);
mockModule("../../components/Infomodal/Infomodal", () => ({
  __esModule: true,
  __skipMerge: true,
  default: {
    warning: mock(),
    error: mock(),
  },
}));

import { reaction } from "mobx";
import "../../tags/visual/View";
import "../../tags/object/RichText";
import "../../tags/object/Image/Image.js";
import AppStore from "../AppStore";

const MINIMAL_CONFIG = '<View><Image name="img" value="$img" /></View>';

function createTestEnv(overrides = {}) {
  return {
    events: {
      hasEvent: mockHasEvent,
      invoke: mockInvoke,
      invokeFirst: mockInvokeFirst,
    },
    messages: {
      CONFIRM_TO_DELETE_ALL_REGIONS: "Delete all?",
    },
    settings: {},
    forceAutoAnnotation: false,
    forceAutoAcceptSuggestions: false,
    ...overrides,
  };
}

function createStore(snapshot = {}, envOverrides) {
  const env = createTestEnv(envOverrides);
  return AppStore.create(
    {
      config: MINIMAL_CONFIG,
      task: { id: 1, data: JSON.stringify({ img: "https://example.com/test.jpg" }) },
      interfaces: ["basic"],
      ...snapshot,
    },
    env,
  );
}

describe("AppStore", () => {
  beforeEach(() => {
    clearAllMocks();
    mockHasEvent.mockReturnValue(false);
    localStorage.setItem("autoAnnotation", "false");
    localStorage.setItem("autoAcceptSuggestions", "false");
    window.APP_SETTINGS = undefined;
  });

  describe("creation and preProcessSnapshot", () => {
    it("creates store with minimal config and task", () => {
      const store = createStore();
      expect(store.config).toBe(MINIMAL_CONFIG);
      expect(store.task).toBeDefined();
      expect(store.task.id).toBe(1);
      expect(store.interfaces).toEqual(["basic"]);
    });

    it("preProcessSnapshot converts customButtons array to map with _replace", () => {
      const store = AppStore.create(
        {
          config: MINIMAL_CONFIG,
          task: { id: 1, data: "{}" },
          interfaces: [],
          customButtons: [{ name: "submit", title: "Submit" }],
        },
        createTestEnv(),
      );
      const replaced = store.customButtons.get("_replace");
      expect(Array.isArray(replaced)).toBe(true);
      expect(replaced[0].name).toBe("submit");
    });

    it("preProcessSnapshot reads autoAnnotation and autoAcceptSuggestions from localStorage", () => {
      localStorage.setItem("autoAnnotation", "true");
      localStorage.setItem("autoAcceptSuggestions", "true");
      const store = createStore();
      expect(store._autoAnnotation).toBe(true);
      expect(store._autoAcceptSuggestions).toBe(true);
    });

    it("preProcessSnapshot resolves user object to id and merges into users", () => {
      window.APP_SETTINGS = { user: { id: 42, first_name: "Test" } };
      const store = AppStore.create(
        {
          config: MINIMAL_CONFIG,
          task: { id: 1, data: "{}" },
          interfaces: [],
          user: { id: 42, first_name: "Test" },
        },
        createTestEnv(),
      );
      expect(store.users.length).toBe(1);
      expect(store.users[0].id).toBe(42);
    });
  });

  describe("views", () => {
    it("events returns getEnv(self).events", () => {
      const store = createStore();
      expect(store.events).toBeDefined();
      expect(store.events.invoke).toBeDefined();
      expect(store.events.hasEvent).toBeDefined();
    });

    it("hasSegmentation is false when no segmentation tools", () => {
      const store = createStore();
      store.initializeStore({});
      expect(store.hasSegmentation).toBe(false);
    });

    it("canGoNextTask is false when taskHistory has zero or one entry", () => {
      const store = createStore();
      store.initializeStore({});
      expect(store.canGoNextTask).toBe(false);
    });

    it("canGoNextTask is true when current task is not last in history", () => {
      const store = createStore();
      store.initializeStore({});
      store.setTaskHistory([
        { taskId: 1, annotationId: null },
        { taskId: 2, annotationId: null },
      ]);
      store.assignTask({ id: 1, data: "{}" });
      expect(store.canGoNextTask).toBe(true);
    });

    it("canGoPrevTask is false when single task in history", () => {
      const store = createStore();
      store.initializeStore({});
      expect(store.canGoPrevTask).toBe(false);
    });

    it("canGoPrevTask is true when current task is not first in history", () => {
      const store = createStore();
      store.setTaskHistory([
        { taskId: 1, annotationId: null },
        { taskId: 2, annotationId: null },
      ]);
      store.assignTask({ id: 2, data: "{}" });
      expect(store.canGoPrevTask).toBe(true);
    });

    it("autoAnnotation reflects forceAutoAnnotation when true", () => {
      const store = createStore({}, { forceAutoAnnotation: true });
      expect(store.autoAnnotation).toBe(true);
    });

    it("autoAnnotation reflects _autoAnnotation when force is false", () => {
      localStorage.setItem("autoAnnotation", "true");
      const store = createStore();
      expect(store.autoAnnotation).toBe(true);
    });

    it("autoAcceptSuggestions reflects forceAutoAcceptSuggestions when true", () => {
      const store = createStore({}, { forceAutoAcceptSuggestions: true });
      expect(store.autoAcceptSuggestions).toBe(true);
    });
  });

  describe("setFlags", () => {
    it("updates only provided flag names", () => {
      const store = createStore();
      store.setFlags({ showingSettings: true, isLoading: true });
      expect(store.showingSettings).toBe(true);
      expect(store.isLoading).toBe(true);
      store.setFlags({ overlapReachedMessage: "Custom message" });
      expect(store.overlapReachedMessage).toBe("Custom message");
    });
  });

  describe("interfaces", () => {
    it("hasInterface returns true when name is in interfaces", () => {
      const store = createStore({ interfaces: ["submit", "skip"] });
      expect(store.hasInterface("submit")).toBe(true);
      expect(store.hasInterface("skip")).toBe(true);
      expect(store.hasInterface("review")).toBe(false);
    });

    it("addInterface appends name to interfaces", () => {
      const store = createStore({ interfaces: ["basic"] });
      store.addInterface("submit");
      expect(store.interfaces).toContain("submit");
    });

    it("toggleInterface adds when value true and not present", () => {
      const store = createStore({ interfaces: ["basic"] });
      store.toggleInterface("submit", true);
      expect(store.interfaces).toContain("submit");
    });

    it("toggleInterface removes when value false", () => {
      const store = createStore({ interfaces: ["basic", "submit"] });
      store.toggleInterface("submit", false);
      expect(store.interfaces).not.toContain("submit");
    });

    it("toggleInterface with no value toggles (add if missing)", () => {
      const store = createStore({ interfaces: ["basic"] });
      store.toggleInterface("submit");
      expect(store.interfaces).toContain("submit");
    });
  });

  describe("region:delete-all hotkey", () => {
    it("confirmDeleteAllRegions asks in the editor confirm dialog and deletes only when confirmed", async () => {
      const { registerConfirmModalDispatch } = await import("../../components/Infomodal/infomodal-dispatch");
      const confirms = [];
      registerConfirmModalDispatch((payload) => payload && confirms.push(payload));
      const confirmSpy = spyOn(window, "confirm");
      try {
        const store = createStore();
        store.initializeStore({});
        const annotation = store.annotationStore.addAnnotation({ userGenerate: true });
        store.annotationStore.selectAnnotation(annotation.id);
        const deleteAll = spyOn(store.annotationStore.selected, "deleteAllRegions").mockImplementation(() => {});

        store.confirmDeleteAllRegions();

        expect(confirmSpy).not.toHaveBeenCalled();
        expect(confirms).toHaveLength(1);
        expect(confirms[0]).toMatchObject({ title: "Delete all regions", content: "Delete all?", okText: "Delete" });
        expect(deleteAll).not.toHaveBeenCalled();

        confirms[0].onOk();
        expect(deleteAll).toHaveBeenCalledTimes(1);
      } finally {
        registerConfirmModalDispatch(null);
        confirmSpy.mockRestore();
      }
    });
  });

  describe("toggle state", () => {
    it("toggleSettings flips showingSettings", () => {
      const store = createStore();
      expect(store.showingSettings).toBe(false);
      store.toggleSettings();
      expect(store.showingSettings).toBe(true);
      store.toggleSettings();
      expect(store.showingSettings).toBe(false);
    });

    it("toggleDescription flips showingDescription", () => {
      const store = createStore();
      store.toggleDescription();
      expect(store.showingDescription).toBe(true);
      store.toggleDescription();
      expect(store.showingDescription).toBe(false);
    });

    it("toggleComments sets showComments", () => {
      const store = createStore();
      store.toggleComments(true);
      expect(store.showComments).toBe(true);
      store.toggleComments(false);
      expect(store.showComments).toBe(false);
    });
  });

  describe("task and history", () => {
    it("assignTask creates task and appends to taskHistory when new", () => {
      const store = createStore();
      store.initializeStore({});
      store.assignTask({ id: 99, data: JSON.stringify({ x: 1 }) });
      expect(store.task.id).toBe(99);
      expect(store.taskHistory.some((h) => h.taskId === 99)).toBe(true);
    });

    it("assignTask stringifies task.data when not already string", () => {
      const store = createStore();
      store.initializeStore({});
      store.assignTask({ id: 2, data: { foo: "bar" } });
      expect(store.task.data).toBe(JSON.stringify({ foo: "bar" }));
    });

    it("setTaskHistory replaces taskHistory", () => {
      const store = createStore();
      store.setTaskHistory([
        { taskId: 10, annotationId: "a1" },
        { taskId: 20, annotationId: null },
      ]);
      expect(store.taskHistory.length).toBe(2);
      expect(store.taskHistory[0].taskId).toBe(10);
    });

    it("moveTaskToHistoryEnd makes an existing entry the newest, keeping its annotation id", () => {
      const store = createStore();
      store.initializeStore({});
      store.setTaskHistory([
        { taskId: 3, annotationId: null },
        { taskId: 76, annotationId: "a76" },
        { taskId: 38, annotationId: null },
      ]);
      store.moveTaskToHistoryEnd(76);
      expect(store.taskHistory.map((h) => [h.taskId, h.annotationId])).toEqual([
        [3, null],
        [38, null],
        [76, "a76"],
      ]);

      // FIT-3847: on the task next_task just served, ">" must not jump to older history entries
      store.assignTask({ id: 76, data: "{}" });
      expect(store.canGoNextTask).toBe(false);
      expect(store.canGoPrevTask).toBe(true);
    });

    it("moveTaskToHistoryEnd appends a task that is not in history", () => {
      const store = createStore();
      store.setTaskHistory([{ taskId: 1, annotationId: null }]);
      store.moveTaskToHistoryEnd(2);
      expect(store.taskHistory.map((h) => h.taskId)).toEqual([1, 2]);
    });

    it("incrementQueuePosition clamps between 1 and queueTotal", () => {
      const store = createStore({ queueTotal: 5, queuePosition: 2 });
      store.incrementQueuePosition(1);
      expect(store.queuePosition).toBe(3);
      store.incrementQueuePosition(10);
      expect(store.queuePosition).toBe(5);
      store.incrementQueuePosition(-10);
      expect(store.queuePosition).toBe(1);
    });

    it("setQueueCounts shows a Data Manager stream's own counts, then submit/skip move the position", () => {
      // FIT-3976: "Label Tasks As Displayed" counts the filtered tasks (5), not the project (20)
      const store = createStore({ queueTotal: 20, queuePosition: 1 });
      store.setQueueCounts(5, 2);
      expect([store.queuePosition, store.queueTotal]).toEqual([3, 5]);

      store.incrementQueuePosition();
      expect([store.queuePosition, store.queueTotal]).toEqual([4, 5]);

      store.setQueueCounts(5, 5);
      expect(store.queuePosition).toBe(5);
    });

    it("addAnnotationToTaskHistory updates current task entry", () => {
      const store = createStore();
      store.initializeStore({});
      store.assignTask({ id: 1, data: "{}" });
      store.addAnnotationToTaskHistory("ann-123");
      const entry = store.taskHistory.find((h) => h.taskId === 1);
      expect(entry.annotationId).toBe("ann-123");
    });
  });

  describe("users", () => {
    it("setUsers replaces users array", () => {
      const store = createStore();
      store.setUsers([
        { id: 1, firstName: "A" },
        { id: 2, firstName: "B" },
      ]);
      expect(store.users.length).toBe(2);
      expect(store.users[0].id).toBe(1);
      expect(store.users[0].firstName).toBe("A");
    });

    it("mergeUsers merges and dedupes by id", () => {
      const store = createStore();
      store.setUsers([{ id: 1, firstName: "A" }]);
      store.mergeUsers([
        { id: 2, firstName: "B" },
        { id: 1, firstName: "A2" },
      ]);
      expect(store.users.length).toBe(2);
      const u1 = store.users.find((u) => u.id === 1);
      expect(u1.firstName).toBe("A");
    });

    it("enrichUsers merges new data into existing users by id", () => {
      const store = createStore();
      store.setUsers([
        { id: 1, firstName: "A" },
        { id: 2, firstName: "B" },
      ]);
      store.enrichUsers([
        { id: 1, email: "a@test.com" },
        { id: 3, firstName: "C" },
      ]);
      const u1 = store.users.find((u) => u.id === 1);
      expect(u1.firstName).toBe("A");
      expect(u1.email).toBe("a@test.com");
      expect(store.users.length).toBe(3);
    });
  });

  describe("assignConfig", () => {
    it("sets config and calls annotationStore.initRoot", () => {
      const store = createStore();
      store.initializeStore({});
      const newConfig = `<View><Labels name="l1" /></View>`;
      store.assignConfig(newConfig);
      expect(store.config).toBe(newConfig);
    });
  });

  describe("auto annotation/suggestions persistence", () => {
    it("setAutoAnnotation updates _autoAnnotation and localStorage", () => {
      const store = createStore();
      store.setAutoAnnotation(true);
      expect(store._autoAnnotation).toBe(true);
      expect(localStorage.getItem("autoAnnotation")).toBe("true");
    });

    it("setAutoAcceptSuggestions updates _autoAcceptSuggestions and localStorage", () => {
      const store = createStore();
      store.setAutoAcceptSuggestions(true);
      expect(store._autoAcceptSuggestions).toBe(true);
      expect(localStorage.getItem("autoAcceptSuggestions")).toBe("true");
    });
  });

  describe("resetAnnotationStore", () => {
    it("calls beforeReset and resetAnnotations on annotation store when present", () => {
      const store = createStore();
      store.initializeStore({});
      const beforeReset = mock();
      const resetAnnotations = mock();
      store.annotationStore.beforeReset = beforeReset;
      store.annotationStore.resetAnnotations = resetAnnotations;
      store.resetAnnotationStore();
      expect(beforeReset).toHaveBeenCalled();
      expect(resetAnnotations).toHaveBeenCalled();
    });
  });

  describe("submitDraft", () => {
    it("resolves when no submitDraft event", async () => {
      const store = createStore();
      store.initializeStore({});
      mockHasEvent.mockReturnValue(false);
      await expect(store.submitDraft(store.annotationStore.selected)).resolves.toBeUndefined();
    });
  });

  describe("initializeStore", () => {
    it("sets initialized and invokes storageInitialized when not yet initialized", () => {
      const store = createStore();
      store.initializeStore({ annotations: [], predictions: [] });
      expect(store.initialized).toBe(true);
      expect(mockInvoke).toHaveBeenCalledWith("storageInitialized", store);
    });

    it("enrichUsers is called when annotations have user refs", () => {
      const store = createStore();
      store.initializeStore({
        annotations: [{ user: 10, completed_by: 20, result: [] }],
      });
      expect(store.users.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("setHistory", () => {
    it("clears history when no history or selected has no pk", () => {
      const store = createStore();
      store.initializeStore({ annotations: [] });
      store.setHistory([{ annotation_id: 99, result: [] }]);
      expect(store.annotationStore.history.length).toBe(0);
    });
  });

  describe("showModal", () => {
    it("calls InfoModal with message and type", async () => {
      const infoModalModule = require("../../components/Infomodal/Infomodal");
      const InfoModal = infoModalModule.default ?? infoModalModule;
      const store = createStore();
      store.showModal("Test message", "warning");
      expect(InfoModal.warning).toHaveBeenCalledWith("Test message");
    });
  });

  describe("waitForDraftSubmission", () => {
    it("resolves immediately when selected is not draft saving", async () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      await expect(store.waitForDraftSubmission()).resolves.toBeUndefined();
    });
  });

  describe("presignUrlForProject", () => {
    it("returns first url from events.invoke result", async () => {
      const store = createStore();
      mockInvoke.mockResolvedValue(["https://presigned.example/url"]);
      const result = await store.presignUrlForProject("https://example.com/key");
      expect(result).toBe("https://presigned.example/url");
    });
  });

  describe("nextTask", () => {
    it("invokes nextTask event when canGoNextTask", () => {
      const store = createStore();
      store.setTaskHistory([
        { taskId: 1, annotationId: null },
        { taskId: 2, annotationId: "a2" },
      ]);
      store.assignTask({ id: 1, data: "{}" });
      store.initializeStore({});
      store.nextTask();
      expect(mockInvoke).toHaveBeenCalledWith("nextTask", 2, "a2");
    });
  });

  describe("prevTask", () => {
    it("invokes prevTask event when canGoPrevTask", () => {
      const store = createStore();
      store.setTaskHistory([
        { taskId: 1, annotationId: "a1" },
        { taskId: 2, annotationId: null },
      ]);
      store.assignTask({ id: 2, data: "{}" });
      store.initializeStore({});
      store.prevTask();
      expect(mockInvoke).toHaveBeenCalledWith("prevTask", 1, "a1");
    });
  });

  describe("skipTask", () => {
    it("invokes skipTask when not enterprise", () => {
      window.APP_SETTINGS = { billing: {} };
      const store = createStore();
      store.initializeStore({});
      store.assignTask({ id: 1, data: "{}" });
      store.skipTask();
      expect(mockInvoke).toHaveBeenCalledWith("skipTask", store, undefined);
      window.APP_SETTINGS = undefined;
    });

    it("does not invoke skipTask when enterprise and allow_skip false and user not manager", () => {
      const store = createStore();
      store.initializeStore({});
      store.assignTask({ id: 1, data: "{}", allow_skip: false });
      window.APP_SETTINGS = { billing: { enterprise: true }, user: { id: 1, role: "AN" } };
      const spy = spyOn(console, "warn").mockImplementation();
      store.skipTask();
      expect(mockInvoke).not.toHaveBeenCalledWith("skipTask", expect.anything(), expect.anything());
      spy.mockRestore();
      window.APP_SETTINGS = undefined;
    });

    it("invokes skipTask when enterprise and user has manager role even if allow_skip false", () => {
      const store = createStore();
      store.initializeStore({});
      store.assignTask({ id: 1, data: "{}", allow_skip: false });
      window.APP_SETTINGS = { billing: { enterprise: true }, user: { id: 1, role: "OW" } };
      store.skipTask();
      expect(mockInvoke).toHaveBeenCalledWith("skipTask", store, undefined);
      window.APP_SETTINGS = undefined;
    });
  });

  describe("unskipTask", () => {
    it("invokes unskipTask event", () => {
      const store = createStore();
      store.initializeStore({});
      store.unskipTask();
      expect(mockInvoke).toHaveBeenCalledWith("unskipTask", store);
    });
  });

  describe("assignTask does not duplicate taskHistory", () => {
    it("does not push when taskId already in taskHistory", () => {
      const store = createStore();
      store.initializeStore({});
      store.assignTask({ id: 1, data: "{}" });
      const len = store.taskHistory.length;
      store.assignTask({ id: 1, data: "{}" });
      expect(store.taskHistory.length).toBe(len);
    });
  });

  describe("submitDraft with event", () => {
    it("resolves when invokeFirst returns a thenable", async () => {
      const store = createStore();
      store.initializeStore({});
      mockHasEvent.mockReturnValue(true);
      mockInvokeFirst.mockReturnValue(Promise.resolve());
      await expect(store.submitDraft(store.annotationStore.selected)).resolves.toBeUndefined();
    });
  });

  describe("isSubmitting guard", () => {
    it("submitAnnotation returns early when isSubmitting", async () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.setFlags({ isSubmitting: true });
      store.submitAnnotation();
      await new Promise((r) => setTimeout(r, 0));
      expect(mockInvoke).not.toHaveBeenCalledWith("submitAnnotation", expect.anything(), expect.anything());
    });

    it("skipTask returns early when isSubmitting", () => {
      const store = createStore();
      store.initializeStore({});
      store.assignTask({ id: 1, data: "{}" });
      store.setFlags({ isSubmitting: true });
      store.skipTask();
      expect(mockInvoke).not.toHaveBeenCalledWith("skipTask", expect.anything(), expect.anything());
    });
  });

  describe("loadSuggestions", () => {
    it("sets awaitingSuggestions and parses response", async () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      const dataParser = mock((r) => r.suggestions);
      const request = Promise.resolve({ suggestions: [{ result: [] }] });
      store.loadSuggestions(request, dataParser);
      expect(store.awaitingSuggestions).toBe(true);
      await request;
      await new Promise((r) => setTimeout(r, 50));
      expect(store.awaitingSuggestions).toBe(false);
      expect(dataParser).toHaveBeenCalled();
    });
  });

  describe("postponeTask", () => {
    it("invokes nextTask after saving draft", async () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.annotationStore.selected.saveDraft = mock().mockResolvedValue(undefined);
      mockInvoke.mockResolvedValue(undefined);
      await store.postponeTask();
      expect(store.annotationStore.selected.saveDraft).toHaveBeenCalledWith({ was_postponed: true });
      expect(mockInvoke).toHaveBeenCalledWith("nextTask");
    });
  });

  describe("beforeDestroy", () => {
    it("runs teardown without errors", () => {
      const store = createStore();
      expect(() => store.beforeDestroy()).not.toThrow();
    });
  });

  describe("prevTask with shouldGoBack", () => {
    it("uses taskHistory[length-1] when shouldGoBack true", () => {
      const store = createStore();
      store.setTaskHistory([
        { taskId: 1, annotationId: "a1" },
        { taskId: 2, annotationId: "a2" },
      ]);
      store.assignTask({ id: 2, data: "{}" });
      store.initializeStore({});
      store.prevTask(null, true);
      expect(mockInvoke).toHaveBeenCalledWith("prevTask", 2, "a2");
    });
  });

  describe("incrementQueuePosition with custom number", () => {
    it("increments by given number", () => {
      const store = createStore({ queueTotal: 10, queuePosition: 3 });
      store.incrementQueuePosition(2);
      expect(store.queuePosition).toBe(5);
    });

    it("decrements when given negative number", () => {
      const store = createStore({ queueTotal: 10, queuePosition: 5 });
      store.incrementQueuePosition(-2);
      expect(store.queuePosition).toBe(3);
    });
  });

  describe("setHistory with matching annotation", () => {
    it("adds history when selected pk matches first item", () => {
      const store = createStore();
      store.initializeStore({
        annotations: [{ id: "a1", pk: 100, result: [] }],
      });
      store.setHistory([
        { annotation_id: 100, result: [] },
        { annotation_id: 99, result: [] },
      ]);
      expect(store.annotationStore.history.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("FIT-720 stub/hydrate: history item pk and hydrateHistoryItem", () => {
    it("preserves numeric pk from API in history items so hydrate can use it", () => {
      const store = createStore();
      store.initializeStore({
        annotations: [{ id: "a1", pk: 100, result: [] }],
      });
      const historyRowId = 46597;
      store.setHistory([
        {
          id: historyRowId,
          annotation_id: 100,
          action: "submitted",
          result: [],
          is_stub: true,
        },
      ]);
      expect(store.annotationStore.history.length).toBe(1);
      const first = store.annotationStore.history[0];
      expect(Number(first.pk)).toBe(historyRowId);
    });

    it("hydrateHistoryItem finds item by MST guid and hydrates then selects", () => {
      const store = createStore();
      store.initializeStore({
        annotations: [{ id: "a1", pk: 100, result: [] }],
      });
      const historyRowId = 46597;
      store.setHistory([
        {
          id: historyRowId,
          annotation_id: 100,
          action: "submitted",
          result: [],
          is_stub: true,
        },
      ]);
      expect(store.annotationStore.history.length).toBe(1);
      const mstGuid = store.annotationStore.history[0].id;
      const fullItem = {
        id: historyRowId,
        annotation_id: 100,
        action: "submitted",
        result: [
          {
            value: { choices: ["neg"] },
            from_name: "label",
            to_name: "text",
            type: "choices",
          },
        ],
      };
      store.hydrateHistoryItem(mstGuid, fullItem);
      expect(store.annotationStore.selectedHistory).toBe(store.annotationStore.history[0]);
      expect(store.annotationStore.selectedHistory.pk).toBeDefined();
      expect(Number(store.annotationStore.selectedHistory.pk)).toBe(historyRowId);
      expect(store.annotationStore.selectedHistory.is_stub).toBe(false);
    });
  });

  describe("version volatile", () => {
    it("exposes version from LSF_VERSION or default", () => {
      const store = createStore();
      expect(typeof store.version).toBe("string");
      expect(store.version).toMatch(/^\d+\.\d+\.\d+$/);
    });
  });

  describe("setCourseBottomBar", () => {
    it("sets volatile course fields and toggles interfaces via action", () => {
      const store = createStore({ interfaces: ["basic", "instruction"] });
      const onOpen = mock();

      store.setCourseBottomBar({
        courses: [{ id: 1, title: "Course A" }],
        hideInstructionsForCourses: true,
        onOpenOnDemandCourse: onOpen,
      });

      expect(store.onDemandCourses).toEqual([{ id: 1, title: "Course A" }]);
      expect(store.hideInstructionsForCourses).toBe(true);
      expect(store.onOpenOnDemandCourse).toBe(onOpen);
      expect(store.interfaces).toContain("learning:on-demand");
      expect(store.interfaces).not.toContain("instruction");
    });

    it("removes learning:on-demand when courses is empty", () => {
      const store = createStore({ interfaces: ["basic", "learning:on-demand"] });

      store.setCourseBottomBar({
        courses: [],
        hideInstructionsForCourses: false,
        onOpenOnDemandCourse: null,
      });

      expect(store.onDemandCourses).toEqual([]);
      expect(store.hideInstructionsForCourses).toBe(false);
      expect(store.interfaces).not.toContain("learning:on-demand");
    });
  });

  describe("setCommentHeaderExtra (UTC-1446 experiment)", () => {
    const HeaderExtra = () => null;

    it("defaults to null", () => {
      expect(createStore().commentHeaderExtra).toBeNull();
    });

    it("stores the component as-is and clears it with null or undefined", () => {
      const store = createStore();

      store.setCommentHeaderExtra(HeaderExtra);
      expect(store.commentHeaderExtra).toBe(HeaderExtra);

      store.setCommentHeaderExtra(null);
      expect(store.commentHeaderExtra).toBeNull();

      store.setCommentHeaderExtra(HeaderExtra);
      store.setCommentHeaderExtra(undefined);
      expect(store.commentHeaderExtra).toBeNull();
    });

    it("is observable, so mounted comment items re-render when the host sets it later", () => {
      const store = createStore();
      const seen = [];
      const dispose = reaction(
        () => store.commentHeaderExtra,
        (value) => seen.push(value),
      );

      store.setCommentHeaderExtra(HeaderExtra);
      store.setCommentHeaderExtra(null);
      dispose();

      expect(seen).toEqual([HeaderExtra, null]);
    });
  });

  describe("host panel (UTC-1446)", () => {
    const config = { title: "Helper", shown: true, onElement: () => {}, onAvailability: () => {} };

    it("is not registered by default", () => {
      const store = createStore();
      expect(store.hostPanel).toBeNull();
      expect(store.hostPanelFocusRequest).toBe(0);
    });

    it("keeps the registration as given, observably, and clears it with null or undefined", () => {
      const store = createStore();
      const seen = [];
      const dispose = reaction(
        () => store.hostPanel,
        (value) => seen.push(value),
      );

      store.setHostPanel(config);
      store.setHostPanel(null);
      store.setHostPanel(config);
      store.setHostPanel(undefined);
      dispose();

      expect(seen).toEqual([config, null, config, null]);
    });

    it("counts focus requests, so the same request made twice is seen twice", () => {
      const store = createStore();
      const seen = [];
      const dispose = reaction(
        () => store.hostPanelFocusRequest,
        (value) => seen.push(value),
      );

      store.focusHostPanel();
      store.focusHostPanel();
      dispose();

      expect(seen).toEqual([1, 2]);
    });
  });

  describe("setDescription", () => {
    it("sets description to a string value", () => {
      const store = createStore();
      store.setDescription("New instructions text");
      expect(store.description).toBe("New instructions text");
    });

    it("clears description when set to undefined", () => {
      const store = createStore();
      store.setDescription("Some text");
      store.setDescription(undefined);
      expect(store.description).toBeNull();
    });
  });

  describe("submit/update/accept/reject/handleCustomButton when isSubmitting", () => {
    it("updateAnnotation returns early when isSubmitting", () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.setFlags({ isSubmitting: true });
      store.updateAnnotation();
      expect(mockInvoke).not.toHaveBeenCalledWith(
        "updateAnnotation",
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
    });

    it("acceptAnnotation returns early when isSubmitting", () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.setFlags({ isSubmitting: true });
      store.acceptAnnotation();
      expect(mockInvoke).not.toHaveBeenCalledWith("acceptAnnotation", expect.anything(), expect.anything());
    });

    it("rejectAnnotation returns early when isSubmitting", () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.setFlags({ isSubmitting: true });
      store.rejectAnnotation({});
      expect(mockInvoke).not.toHaveBeenCalledWith("rejectAnnotation", expect.anything(), expect.anything());
    });

    it("handleCustomButton returns early when isSubmitting", () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.setFlags({ isSubmitting: true });
      store.handleCustomButton({ name: "submit", title: "Submit" });
      expect(mockInvoke).not.toHaveBeenCalledWith(
        "customButton",
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
    });
  });

  describe("own annotation in review (review:deny-own)", () => {
    const ownAnnotationStore = (interfaces, extra = {}) => {
      const store = createStore({ interfaces, user: { id: 7 }, users: [{ id: 7 }, { id: 8 }], ...extra });
      store.initializeStore({
        annotations: [
          { id: 1, pk: 1, result: [], user: 7 },
          { id: 2, pk: 2, result: [], user: 8 },
        ],
      });
      return store;
    };
    const select = (store, pk) => {
      const all = store.annotationStore.annotations;
      store.annotationStore.selectAnnotation(all.find((a) => String(a.pk) === String(pk)).id);
    };

    it("acceptAnnotation and rejectAnnotation do nothing on the reviewer's own annotation", async () => {
      const store = ownAnnotationStore(["basic", "review", "review:deny-own"]);
      select(store, 1);

      expect(store.annotationStore.selected.isOwnReviewBlocked).toBe(true);
      store.acceptAnnotation();
      store.rejectAnnotation({});
      await new Promise((r) => setTimeout(r, 0));

      expect(mockInvoke).not.toHaveBeenCalledWith("acceptAnnotation", expect.anything(), expect.anything());
      expect(mockInvoke).not.toHaveBeenCalledWith("rejectAnnotation", expect.anything(), expect.anything());
    });

    it("submit and reject hotkeys do nothing on the reviewer's own annotation", async () => {
      const events = [];
      const originalDispatch = window.dispatchEvent.bind(window);
      window.dispatchEvent = (event) => {
        events.push(event);
        return originalDispatch(event);
      };
      try {
        const store = ownAnnotationStore(["basic", "review", "review:deny-own"], {
          customButtons: { reject: [{ name: "remove", title: "Remove", menu: false }] },
        });
        select(store, 1);

        store.handleSubmitHotkey();
        store.handleSkipHotkey();
        await new Promise((r) => setTimeout(r, 0));

        expect(events.some((event) => event.type === "lsf:reject-with-action")).toBe(false);
        expect(mockInvoke).not.toHaveBeenCalledWith("acceptAnnotation", expect.anything(), expect.anything());

        select(store, 2);
        store.handleSkipHotkey();
        expect(events.find((event) => event.type === "lsf:reject-with-action")?.detail?.name).toBe("remove");
      } finally {
        window.dispatchEvent = originalDispatch;
      }
    });

    it("does not block another user's annotation, or own annotations without review:deny-own", () => {
      const store = ownAnnotationStore(["basic", "review", "review:deny-own"]);
      select(store, 2);
      expect(store.annotationStore.selected.isOwnReviewBlocked).toBe(false);

      const managerStore = ownAnnotationStore(["basic", "review"]);
      select(managerStore, 1);
      expect(managerStore.annotationStore.selected.isOwnReviewBlocked).toBe(false);
    });
  });

  describe("isLoading guard", () => {
    it("submitAnnotation returns early when isLoading", async () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.setFlags({ isLoading: true });
      store.submitAnnotation();
      await new Promise((r) => setTimeout(r, 0));
      expect(mockInvoke).not.toHaveBeenCalledWith("submitAnnotation", expect.anything(), expect.anything());
    });

    it("updateAnnotation returns early when isLoading", () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.setFlags({ isLoading: true });
      store.updateAnnotation();
      expect(mockInvoke).not.toHaveBeenCalledWith(
        "updateAnnotation",
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
    });

    it("acceptAnnotation returns early when isLoading", () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.setFlags({ isLoading: true });
      store.acceptAnnotation();
      expect(mockInvoke).not.toHaveBeenCalledWith("acceptAnnotation", expect.anything(), expect.anything());
    });

    it("skipTask returns early when isLoading", () => {
      const store = createStore();
      store.initializeStore({});
      store.assignTask({ id: 1, data: "{}" });
      store.setFlags({ isLoading: true });
      store.skipTask();
      expect(mockInvoke).not.toHaveBeenCalledWith("skipTask", expect.anything(), expect.anything());
    });
  });

  describe("hydrated hotkey latch", () => {
    const createSubmitStore = () => {
      const store = createStore({ interfaces: ["submit", "update", "skip"] });
      store.initializeStore({ annotations: [{ result: [] }] });
      return store;
    };

    it("setHydrated toggles the flag and it defaults to true", () => {
      const store = createSubmitStore();
      expect(store.hydrated).toBe(true);
      store.setHydrated(false);
      expect(store.hydrated).toBe(false);
      store.setHydrated(true);
      expect(store.hydrated).toBe(true);
    });

    it("submit hotkey fires when hydrated", async () => {
      const store = createSubmitStore();
      store.handleSubmitHotkey();
      await new Promise((r) => setTimeout(r, 0));
      expect(mockInvoke).toHaveBeenCalledWith("submitAnnotation", expect.anything(), expect.anything());
    });

    it("submit hotkey is inert while not hydrated", async () => {
      const store = createSubmitStore();
      store.setHydrated(false);
      store.handleSubmitHotkey();
      await new Promise((r) => setTimeout(r, 0));
      expect(mockInvoke).not.toHaveBeenCalledWith("submitAnnotation", expect.anything(), expect.anything());
    });

    it("submit hotkey is inert when there is no task to label", async () => {
      const store = createSubmitStore();
      store.setFlags({ noTask: true });
      store.handleSubmitHotkey();
      await new Promise((r) => setTimeout(r, 0));
      expect(mockInvoke).not.toHaveBeenCalledWith("submitAnnotation", expect.anything(), expect.anything());
    });

    it("submit hotkey fires again once re-hydrated", async () => {
      const store = createSubmitStore();
      store.setHydrated(false);
      store.handleSubmitHotkey();
      await new Promise((r) => setTimeout(r, 0));
      expect(mockInvoke).not.toHaveBeenCalledWith("submitAnnotation", expect.anything(), expect.anything());
      store.setHydrated(true);
      store.handleSubmitHotkey();
      await new Promise((r) => setTimeout(r, 0));
      expect(mockInvoke).toHaveBeenCalledWith("submitAnnotation", expect.anything(), expect.anything());
    });

    it("skip hotkey is inert while not hydrated", () => {
      const store = createSubmitStore();
      store.setHydrated(false);
      store.handleSkipHotkey();
      expect(mockInvoke).not.toHaveBeenCalledWith("skipTask", expect.anything(), expect.anything());
    });

    it("skip hotkey fires when hydrated", () => {
      const store = createSubmitStore();
      store.handleSkipHotkey();
      expect(mockInvoke.mock.calls.some(([event]) => event === "skipTask")).toBe(true);
    });

    it("skip hotkey in review applies the primary reject action even when the menu is closed", () => {
      const events = [];
      const originalDispatch = window.dispatchEvent.bind(window);
      window.dispatchEvent = (event) => {
        events.push(event);
        return originalDispatch(event);
      };
      try {
        const store = createStore({
          interfaces: ["review"],
          customButtons: {
            reject: [
              { name: "remove", title: "No Rework", menu: true, isPrimary: true },
              { name: "requeue", title: "Return to Annotator", menu: true },
            ],
          },
        });
        store.initializeStore({ annotations: [{ result: [] }] });
        store.handleSkipHotkey();
        const rejectEvent = events.find((event) => event.type === "lsf:reject-with-action");
        expect(rejectEvent?.detail?.name).toBe("remove");
        expect(events.some((event) => event.type === "lsf:open-reject-menu")).toBe(false);
      } finally {
        window.dispatchEvent = originalDispatch;
      }
    });

    it("skip hotkey in review uses a single menu:false custom reject instead of generic rejectAnnotation", () => {
      const events = [];
      const originalDispatch = window.dispatchEvent.bind(window);
      window.dispatchEvent = (event) => {
        events.push(event);
        return originalDispatch(event);
      };
      try {
        const store = createStore({
          interfaces: ["review"],
          customButtons: {
            reject: [{ name: "redistribute", title: "Pass to Another Annotator", menu: false }],
          },
        });
        store.initializeStore({ annotations: [{ result: [] }] });
        store.handleSkipHotkey();
        expect(events.find((event) => event.type === "lsf:reject-with-action")?.detail?.name).toBe("redistribute");
        expect(mockInvoke).not.toHaveBeenCalledWith("rejectAnnotation", expect.anything(), expect.anything());
      } finally {
        window.dispatchEvent = originalDispatch;
      }
    });
  });

  describe("submitAnnotation when validate fails", () => {
    it("does not invoke event when entity.validate returns false", () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      store.annotationStore.selected.validate = mock().mockReturnValue(false);
      store.submitAnnotation();
      expect(mockInvoke).not.toHaveBeenCalledWith("submitAnnotation", expect.anything(), expect.anything());
    });
  });

  describe("submitAnnotation when validate passes", () => {
    it("invokes submitAnnotation event and incrementQueuePosition", async () => {
      const store = createStore({ queueTotal: 5, queuePosition: 0 });
      store.initializeStore({ annotations: [{ result: [] }] });
      const entity = store.annotationStore.selected;
      entity.beforeSend = mock();
      entity.validate = mock().mockReturnValue(true);
      entity.sendUserGenerate = mock();
      entity.dropDraft = mock();
      mockInvoke.mockResolvedValue(undefined);
      store.submitAnnotation();
      await new Promise((r) => setTimeout(r, 300));
      expect(mockInvoke).toHaveBeenCalledWith("submitAnnotation", store, entity);
      expect(store.queuePosition).toBe(1);
    });
  });

  describe("updateAnnotation when validate passes", () => {
    it("invokes updateAnnotation event", async () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [] }] });
      const entity = store.annotationStore.selected;
      entity.beforeSend = mock();
      entity.validate = mock().mockReturnValue(true);
      entity.sendUserGenerate = mock();
      entity.dropDraft = mock();
      mockInvoke.mockResolvedValue(undefined);
      store.updateAnnotation({ extra: "data" });
      await new Promise((r) => setTimeout(r, 300));
      expect(mockInvoke).toHaveBeenCalledWith("updateAnnotation", store, entity, { extra: "data" });
    });

    it("clears acceptedState after a successful update so a prior review is stale", async () => {
      const store = createStore();
      store.initializeStore({ annotations: [{ result: [], accepted_state: "accepted" }] });
      const entity = store.annotationStore.selected;
      entity.beforeSend = mock();
      entity.validate = mock().mockReturnValue(true);
      entity.sendUserGenerate = mock();
      entity.dropDraft = mock();
      mockInvoke.mockResolvedValue(undefined);
      expect(entity.acceptedState).toBe("accepted");
      store.updateAnnotation();
      await new Promise((r) => setTimeout(r, 300));
      expect(entity.acceptedState).toBeNull();
    });
  });
});
