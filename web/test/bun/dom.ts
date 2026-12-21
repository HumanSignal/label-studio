import React from "react";
import * as matchers from "@testing-library/jest-dom/matchers";
import { afterEach, expect, mock } from "bun:test";
import { JSDOM } from "jsdom";
import fetchMock from "../../libs/editor/__mocks__/jest-fetch-mock.js";

import { bunJest, resetMockState } from "./compat";
expect.extend(matchers);
// Expose mockFF globally so test files don't need deep relative __mocks__ imports
import { mockFF } from "../../libs/editor/__mocks__/global";
(globalThis as any).mockFF = mockFF;

const reactNoisePatterns = [
  /^You are using a whole package of antd/,
  /^Stage not found for area #/,
  /^LSF: annotation accessed before store is initialized/,
  /^Drawing tool model needs to implement .*$/,
  /^MultipleClicksMixin model needs to implement .*$/,
  /^Warning: React does not recognize the `.*` prop on a DOM element\./,
  /^Warning: Function components cannot be given refs\./,
  /^Warning: forwardRef render functions accept exactly two parameters/,
  /^Warning: .*`ref` is not a prop\./,
  /^Warning: <.*> is using incorrect casing\./,
  /^Warning: The tag <.*> is unrecognized in this browser\./,
  /^Warning: Received `.*` for a non-boolean attribute `.*`\./,
  /^Warning: Invalid value for prop `.*` on <.*> tag\./,
  /^Warning: Invalid event handler property `.*`\./,
  /^Warning: Unknown event handler property `.*`\./,
  /^Warning: Cannot update a component \(`.*`\) while rendering a different component \(`.*`\)\./,
  /^Error: Not implemented: window\.computedStyle\(elt, pseudoElt\)/,
  /^Error: Not implemented: navigation \(except hash changes\)/,
];

const shouldSuppressReactNoise = (args: unknown[]) => {
  const [first] = args;
  if (typeof first !== "string") return false;
  return reactNoisePatterns.some((pattern) => pattern.test(first));
};

const originalConsoleError = console.error.bind(console);
const originalConsoleWarn = console.warn.bind(console);

console.error = (...args: unknown[]) => {
  if (shouldSuppressReactNoise(args)) return;
  originalConsoleError(...args);
};

console.warn = (...args: unknown[]) => {
  if (shouldSuppressReactNoise(args)) return;
  originalConsoleWarn(...args);
};

if (typeof window === "undefined") {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
  (globalThis as any).window = dom.window;
  (globalThis as any).document = dom.window.document;
  (globalThis as any).navigator = dom.window.navigator;
  (globalThis as any).localStorage = dom.window.localStorage;
  (globalThis as any).sessionStorage = dom.window.sessionStorage;
  (globalThis as any).Storage = dom.window.Storage;
  (globalThis as any).HTMLElement = dom.window.HTMLElement;
  (globalThis as any).Element = dom.window.Element;
  (globalThis as any).HTMLDivElement = dom.window.HTMLDivElement;
  (globalThis as any).HTMLCanvasElement = dom.window.HTMLCanvasElement;
  (globalThis as any).HTMLMediaElement = dom.window.HTMLMediaElement;
  (globalThis as any).HTMLInputElement = dom.window.HTMLInputElement;
  (globalThis as any).HTMLTextAreaElement = dom.window.HTMLTextAreaElement;
  (globalThis as any).HTMLSelectElement = dom.window.HTMLSelectElement;
  (globalThis as any).HTMLButtonElement = dom.window.HTMLButtonElement;
  (globalThis as any).Event = dom.window.Event;
  (globalThis as any).Node = dom.window.Node;
  (globalThis as any).MutationObserver = dom.window.MutationObserver;
}
// Ensure localStorage/sessionStorage always match window's, even if window was already defined
(globalThis as any).localStorage = (window as any).localStorage;
(globalThis as any).sessionStorage = (window as any).sessionStorage;
(globalThis as any).MouseEvent = (window as any).MouseEvent;
(globalThis as any).KeyboardEvent = (window as any).KeyboardEvent;
(globalThis as any).FocusEvent = (window as any).FocusEvent;
(globalThis as any).WheelEvent = (window as any).WheelEvent;
(globalThis as any).SVGElement = (window as any).SVGElement;
(globalThis as any).HTMLIFrameElement = (window as any).HTMLIFrameElement;
(globalThis as any).HTMLInputElement = (window as any).HTMLInputElement;
(globalThis as any).HTMLTextAreaElement = (window as any).HTMLTextAreaElement;
(globalThis as any).HTMLSelectElement = (window as any).HTMLSelectElement;
(globalThis as any).HTMLButtonElement = (window as any).HTMLButtonElement;
(globalThis as any).Option = (window as any).Option;
(globalThis as any).CustomEvent = (window as any).CustomEvent;
(globalThis as any).DOMParser = (window as any).DOMParser;
(globalThis as any).NodeFilter = (window as any).NodeFilter;
(globalThis as any).Range = (window as any).Range;
(globalThis as any).XPathResult = (window as any).XPathResult;
(globalThis as any).Image = (window as any).Image;
(globalThis as any).XMLHttpRequest = (window as any).XMLHttpRequest;
(globalThis as any).MutationObserver = (window as any).MutationObserver;
(globalThis as any).alert = (window as any).alert = mock();
(globalThis as any).confirm = (window as any).confirm = mock(() => true);
(globalThis as any).prompt = (window as any).prompt = mock(() => "");
const _pendingRAFs = new Map<number, ReturnType<typeof setTimeout>>();
let _rafCounter = 0;
const _trackingRAF = (cb: FrameRequestCallback) => {
  const id = ++_rafCounter;
  const timer = setTimeout(() => {
    _pendingRAFs.delete(id);
    cb(performance.now());
  }, 16);
  _pendingRAFs.set(id, timer);
  return id;
};
const _trackingCAF = (id: number) => {
  const timer = _pendingRAFs.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    _pendingRAFs.delete(id);
  }
};
(globalThis as any).requestAnimationFrame = (window as any).requestAnimationFrame = _trackingRAF;
(globalThis as any).cancelAnimationFrame = (window as any).cancelAnimationFrame = _trackingCAF;
(globalThis as any).getComputedStyle = window.getComputedStyle.bind(window);

// React's legacy input-event polyfill can call attachEvent/detachEvent in jsdom.
// Emulate the minimal IE-style propertychange contract via input/change events.
const ensureLegacyInputEventApis = () => {
  const proto = (window as any).HTMLElement?.prototype;
  if (!proto) return;
  if (typeof proto.attachEvent === "function" && typeof proto.detachEvent === "function") return;

  const listeners = new WeakMap<object, Map<Function, EventListener>>();

  if (typeof proto.attachEvent !== "function") {
    proto.attachEvent = function (eventName: string, handler: Function) {
      if (eventName !== "onpropertychange" || typeof handler !== "function") return;

      const wrapped: EventListener = (event) => {
        (event as any).propertyName = "value";
        handler.call(this, event);
      };

      let map = listeners.get(this);
      if (!map) {
        map = new Map();
        listeners.set(this, map);
      }
      map.set(handler, wrapped);

      this.addEventListener("input", wrapped);
      this.addEventListener("change", wrapped);
    };
  }

  if (typeof proto.detachEvent !== "function") {
    proto.detachEvent = function (eventName: string, handler: Function) {
      if (eventName !== "onpropertychange" || typeof handler !== "function") return;

      const wrapped = listeners.get(this)?.get(handler);
      if (!wrapped) return;

      this.removeEventListener("input", wrapped);
      this.removeEventListener("change", wrapped);
      listeners.get(this)?.delete(handler);
    };
  }
};

ensureLegacyInputEventApis();

const _origGetSelection =
  (document as any).getSelection?.bind(document) ?? (window as any).getSelection?.bind(window) ?? (() => null);

const ensureSelectionApis = () => {
  (window as any).getSelection = _origGetSelection;
  (globalThis as any).getSelection = _origGetSelection;
};

ensureSelectionApis();
(window as any).APP_SETTINGS = { ...(window as any).APP_SETTINGS, hostname: "http://localhost" };
(globalThis as any).APP_SETTINGS = (window as any).APP_SETTINGS;

// Keep classic JSX and old libs happy.
(globalThis as any).React = React;
(window as any).React = React;

// Import RTL's /pure build (no auto-cleanup afterEach) and expose it as the
// main "@testing-library/react" module.  We handle cleanup ourselves in our
// afterEach with a try-catch so it can never hang the runner.
const _rtlPure = await import("@testing-library/react/pure");
mock.module("@testing-library/react", () => _rtlPure);
const _rtlCleanup = _rtlPure.cleanup;

// Lightweight plugin mocks for style/static imports.
if (typeof Bun !== "undefined" && typeof Bun.plugin === "function") {
  Bun.plugin({
    name: "bun-test-style-and-asset-mocks",
    setup(build) {
      // Load Phosphor's real CommonJS bundle once per registry instead of
      // importing thousands of separate modules through the ESM barrel.
      build.onLoad({ filter: /[\\/]@phosphor-icons[\\/]react[\\/]dist[\\/]index\.es\.js$/ }, () => ({
        loader: "object",
        exports: require("@phosphor-icons/react"),
      }));

      build.onLoad({ filter: /\.(css|scss|sass|less)$/ }, () => ({
        loader: "js",
        contents: "export default new Proxy({}, { get: (_, key) => key });",
      }));
      build.onLoad({ filter: /\.(svg|png|jpg|jpeg|gif|webp)$/ }, () => ({
        loader: "js",
        contents:
          "import React from 'react'; export const ReactComponent = React.forwardRef((props, ref) => React.createElement('svg', { ...props, ref })); export default '';",
      }));
    },
  });
}

const createDefaultFetchMock = () => mock(async () => new Response("{}", { status: 200 })) as any;
globalThis.fetch = createDefaultFetchMock();
if (!(globalThis as any).customElements) {
  (globalThis as any).customElements = {
    define: mock(),
    get: mock(() => undefined),
    whenDefined: mock(async () => undefined),
  };
}
mock.module("jest-fetch-mock", () => ({ default: fetchMock, ...fetchMock }));
mock.module("react-konva-utils", () => {
  const React = require("react");
  const Portal = (props: { children?: React.ReactNode }) => React.createElement(React.Fragment, null, props?.children);
  return {
    __esModule: true,
    Portal,
    default: { Portal },
  };
});
mock.module("@adobe/css-tools", () => ({}));
mock.module("react-markdown", () => ({
  __esModule: true,
  default: ({ children }: { children?: unknown }) => children ?? null,
}));
mock.module("rehype-raw", () => ({
  __esModule: true,
  default: () => undefined,
}));

// Konva requires native canvas in node-mode; keep existing test behavior by stubbing.
mock.module("konva", () => {
  const noop = () => {};
  class KonvaNode {
    on = noop;
    off = noop;
    destroy = noop;
    remove = noop;
    getLayer() {
      return null;
    }
    getStage() {
      return null;
    }
    getParent() {
      return null;
    }
  }
  class Transformer extends KonvaNode {
    nodes() {
      return [];
    }
    forceUpdate = noop;
  }
  class Transform {
    m = [1, 0, 0, 1, 0, 0];
    copy() {
      return new Transform();
    }
    point(p: any) {
      return p;
    }
    translate() {
      return this;
    }
    scale() {
      return this;
    }
    rotate() {
      return this;
    }
    invert() {
      return this;
    }
    getMatrix() {
      return this.m;
    }
    multiply() {
      return this;
    }
  }
  const konva = {
    Transformer,
    Transform,
    Node: KonvaNode,
    Group: class extends KonvaNode {},
    Layer: class extends KonvaNode {},
    Stage: class extends KonvaNode {},
    Rect: class extends KonvaNode {},
    Circle: class extends KonvaNode {},
    Line: class extends KonvaNode {},
    Image: class extends KonvaNode {},
    Text: class extends KonvaNode {},
    Shape: class extends KonvaNode {},
    Arrow: class extends KonvaNode {},
    Path: class extends KonvaNode {},
    Label: class extends KonvaNode {},
    Tag: class extends KonvaNode {},
    Ring: class extends KonvaNode {},
    getAngle: (a: number) => a,
    showWarnings: false,
  };
  return { default: konva, ...konva };
});

globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
} as any;

globalThis.IntersectionObserver = class IntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
} as any;

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: mock().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: mock(),
    removeListener: mock(),
    addEventListener: mock(),
    removeEventListener: mock(),
    dispatchEvent: mock(),
  })),
});

if (typeof (window as any).Range !== "undefined") {
  const rangeProto = (window as any).Range.prototype;
  if (typeof rangeProto.getBoundingClientRect !== "function") {
    rangeProto.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      toJSON: () => ({}),
    });
  }
  if (typeof rangeProto.getClientRects !== "function") {
    rangeProto.getClientRects = () => [];
  }
}

const canvas2dMock = {
  fillRect: mock(),
  clearRect: mock(),
  getImageData: mock(() => ({ data: new Uint8ClampedArray(4) })),
  putImageData: mock(),
  createImageData: mock(() => []),
  setTransform: mock(),
  drawImage: mock(),
  save: mock(),
  restore: mock(),
  beginPath: mock(),
  moveTo: mock(),
  lineTo: mock(),
  closePath: mock(),
  stroke: mock(),
  translate: mock(),
  scale: mock(),
  rotate: mock(),
  arc: mock(),
  fill: mock(),
  measureText: mock(() => ({ width: 0 })),
  transform: mock(),
  rect: mock(),
  clip: mock(),
};

HTMLCanvasElement.prototype.getContext = function (contextType: string) {
  if (contextType === "2d" || (contextType && String(contextType).toLowerCase() === "2d")) return canvas2dMock as any;
  return null;
} as any;

HTMLCanvasElement.prototype.toDataURL = function () {
  return "data:image/png;base64,stub";
};

const mediaMock = {
  paused: true,
  duration: Number.NaN,
  _loaded: false,
  _load(media: HTMLMediaElement) {
    media.dispatchEvent(new Event("loadedmetadata"));
    media.dispatchEvent(new Event("loadeddata"));
    media.dispatchEvent(new Event("canplaythrough"));
  },
  _resetMock(media: HTMLMediaElement) {
    (media as any)._mock = { ...mediaMock };
  },
  _supportsTypes: ["video/mp4", "video/webm", "video/ogg", "audio/mp3", "audio/webm", "audio/ogg", "audio/wav"],
};

Object.defineProperty(window.HTMLMediaElement.prototype, "_mock", {
  configurable: true,
  get() {
    const state = { ...mediaMock, _supportsTypes: [...mediaMock._supportsTypes] };
    Object.defineProperty(this, "_mock", { configurable: true, writable: true, value: state });
    return state;
  },
  set(value) {
    Object.defineProperty(this, "_mock", { configurable: true, writable: true, value });
  },
});

Object.defineProperty(window.HTMLMediaElement.prototype, "paused", {
  get() {
    return (this as any)._mock.paused;
  },
  configurable: true,
});

Object.defineProperty(window.HTMLMediaElement.prototype, "duration", {
  get() {
    return (this as any)._mock.duration;
  },
  set(value: number) {
    (this as any)._mock.duration = value;
  },
  configurable: true,
});

window.HTMLMediaElement.prototype.load = function () {
  const m = (this as any)._mock;
  if (!m._loaded) m._load(this);
  this.dispatchEvent(new Event("load"));
};

window.HTMLMediaElement.prototype.play = function () {
  const m = (this as any)._mock;
  if (!m._loaded) m._load(this);
  m.paused = false;
  this.dispatchEvent(new Event("play"));
};

window.HTMLMediaElement.prototype.pause = function () {
  (this as any)._mock.paused = true;
  this.dispatchEvent(new Event("pause"));
};

window.HTMLMediaElement.prototype.canPlayType = function (type: string) {
  return (this as any)._mock._supportsTypes.includes(type) ? "maybe" : "";
};

if (typeof (window as any).Image !== "undefined" && typeof (window as any).Image.prototype?.decode !== "function") {
  (window as any).Image.prototype.decode = async () => undefined;
}

const _origDocQuerySelector = document.querySelector.bind(document);
const _origDocQSAll = document.querySelectorAll.bind(document);
const _origGetComputedStyle = window.getComputedStyle;

afterEach(() => {
  // Restore real timers first — prevents fake timer leaks between files from
  // poisoning subsequent tests (e.g. lodash-replacements, throttle tests).
  // Must happen before RAF cleanup since clearTimeout needs real timers.
  try {
    bunJest.useRealTimers();
  } catch {
    /* ignore if already using real timers */
  }
  for (const timer of _pendingRAFs.values()) clearTimeout(timer);
  _pendingRAFs.clear();
  try {
    _rtlCleanup();
  } catch {
    /* prevent RTL act() cleanup from hanging the runner */
  }
  // Scrub leftover DOM nodes — RTL cleanup only removes its own containers;
  // direct DOM manipulations (appendChild, innerHTML, etc.) from earlier tests
  // accumulate in Bun's shared process, bloating document.body over time.
  document.body.innerHTML = "";
  document.head.querySelectorAll("style:not([data-bun-preload])").forEach((el) => el.remove());
  ensureSelectionApis();
  document.querySelector = _origDocQuerySelector;
  document.querySelectorAll = _origDocQSAll;
  window.getComputedStyle = _origGetComputedStyle;

  if (typeof (mock as any).restore === "function") {
    (mock as any).restore();
  }
  globalThis.fetch = createDefaultFetchMock();
  resetMockState();
  if (typeof fetchMock.resetMocks === "function") fetchMock.resetMocks();
  const settings = (window as any).APP_SETTINGS;
  if (settings?.user && typeof settings.user === "object" && typeof settings.user.id !== "number") {
    delete settings.user;
  }

  // Guard against tests that set window.APP_SETTINGS = undefined; ApiConfig.js reads
  // window.APP_SETTINGS.hostname at module-evaluation time, so a missing hostname
  // causes an unhandled error when the next test file is loaded in the same worker.
  if (!(window as any).APP_SETTINGS) {
    (window as any).APP_SETTINGS = { hostname: "http://localhost" };
  } else if (!(window as any).APP_SETTINGS.hostname) {
    (window as any).APP_SETTINGS = { ...(window as any).APP_SETTINGS, hostname: "http://localhost" };
  }
});
