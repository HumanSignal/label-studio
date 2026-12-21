import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useHistory } from "react-router";
import { ErrorDialog } from "../../components/Error/ErrorDialog";
import { ConfigContext } from "../../providers/ConfigProvider";
import { absoluteURL, removePrefix } from "../../utils/helpers";
import { clearScriptsCache, isScriptValid, reInsertScripts, replaceScript } from "../../utils/scripts";
import { UNBLOCK_HISTORY_MESSAGE } from "../constants";

const pageCache = new Map();

const pageFromHTML = (html) => {
  const parser = new DOMParser();
  const document = parser.parseFromString(html, "text/html");
  return document;
};

// Same-origin responses are "basic"; "default" is a Response built by hand, which a real fetch never returns.
const APP_RESPONSE_TYPES = new Set(["basic", "default"]);

/** Whether the response came from this app's origin, after any redirects. */
const isAppResponse = (response) => {
  if (!APP_RESPONSE_TYPES.has(response.type)) return false;
  if (!response.url) return true;

  try {
    return new URL(response.url).origin === location.origin;
  } catch {
    return false;
  }
};

const isHTMLResponse = (response) => {
  const contentType = response.headers.get("content-type");

  return !contentType || contentType.includes("text/html");
};

const navigateTo = (url) => {
  window.location.assign(url);
};

/** Loads the page's HTML. A failure is reported through `onError` and resolves to nothing. */
const loadAsyncPage = async (url, onError) => {
  try {
    if (pageCache.has(url)) {
      return pageCache.get(url);
    }
    const response = await fetch(url);

    // Only this app's own pages are swapped in. Anything else (a redirect to another origin, or a file
    // that is not an HTML page) is opened as a normal browser navigation instead.
    if (!isAppResponse(response)) {
      navigateTo(url);
      return null;
    }

    const html = await response.text();

    if (response.status === 401) {
      location.href = absoluteURL("/");
      return;
    }

    if (!response.ok) {
      onError?.({
        title: `Error ${response.status}: ${response.statusText}`,
        errorId: response.status,
        stacktrace: `Cannot load url ${url}\n\n${html}`,
      });
      return null;
    }

    if (!isHTMLResponse(response)) {
      navigateTo(url);
      return null;
    }

    pageCache.set(url, html);
    return html;
  } catch (_err) {
    onError?.({
      possum: false,
      title: "Connection refused",
      message: "Server not responding. Is it still running?",
    });
    return null;
  }
};

/**
 * @param {HTMLElement} oldNode
 * @param {HTMLElement} newNode
 */
const swapNodes = async (oldNode, newNode) => {
  if (oldNode && newNode) {
    oldNode.replaceWith(newNode);
    await reInsertScripts(newNode);
  }
};

/**
 * @param {Document} oldPage
 * @param {Document} newPage
 */
const swapAppSettings = async (oldPage, newPage) => {
  const oldSettings = oldPage.querySelector("script#app-settings");
  const newSettings = newPage.querySelector("script#app-settings");

  if (oldSettings && newSettings) {
    await replaceScript(oldSettings, {
      sourceScript: newSettings,
      forceUpdate: true,
    });
  }
};

/**
 * @param {Document} oldPage
 * @param {Document} newPage
 */
const swapContent = async (oldPage, newPage) => {
  const currentContent = oldPage.querySelector("#dynamic-content");
  const newContent = newPage.querySelector("#dynamic-content");

  if (currentContent && newContent) {
    await swapNodes(currentContent, newContent);
  } else {
    await swapNodes(oldPage.body.children[0], newContent, { removeOld: false });
  }
};

/** @param {HTMLElement} nodes */
const nodesToSignatures = (nodes) => {
  return new Set(Array.from(nodes).map((n) => n.outerHTML));
};

/**
 * @param {HTMLHeadElement} oldHead
 * @param {HTMLHeadElement} newHead
 */
const swapHeadScripts = async (oldHead, newHead) => {
  swapNodes(oldHead.querySelector("title"), newHead.querySelector("title"));

  const fragment = document.createDocumentFragment();

  Array.from(newHead.querySelectorAll("script"))
    .filter((script) => isScriptValid(script))
    .forEach((script) => fragment.appendChild(script));

  Array.from(oldHead.querySelectorAll("script"))
    .filter((script) => isScriptValid(script))
    .forEach((script) => script.remove());

  oldHead.appendChild(fragment);
  await reInsertScripts(oldHead);
};

/**
 * @param {Document} oldPage
 * @param {Document} newPage
 */
const swapStylesheets = async (oldPage, newPage) => {
  const linkSelector = ["style:not([data-replaced])", "link[rel=stylesheet]:not([data-replaced])"].join(", ");
  const oldStyles = Array.from(oldPage.querySelectorAll(linkSelector));
  const newStyles = Array.from(newPage.querySelectorAll(linkSelector));

  const existingSignatures = nodesToSignatures(oldStyles);
  const stylesToReplace = newStyles.filter((style) => !existingSignatures.has(style.outerHTML));

  await Promise.all(
    stylesToReplace.map(
      (style) =>
        new Promise((resolve) => {
          style.onload = () => resolve(style.outerHTML);
          document.head.append(style);
        }),
    ),
  );
};

/** @param {Document} newPage */
const swapPageParts = async (newPage, onReady) => {
  document.title = newPage.title;

  await swapStylesheets(document, newPage);
  await swapHeadScripts(document.head, newPage.head);
  await swapAppSettings(document, newPage);
  await swapContent(document, newPage);
  onReady?.();
};

// Links that resolve a task's file from cloud storage, the same paths the service worker handles
const STORAGE_PATHS = /\/presign\/|\/resolve\//;

const isVisitable = (target) => {
  if (!target) return false;
  if (target.dataset.external) return false;
  if (target.getAttribute("href").match(/#/)) return false;
  if (target.origin !== location.origin) return false;
  // Storage links redirect to the stored file, which the browser opens on its own
  if (STORAGE_PATHS.test(target.pathname)) return false;

  return true;
};

const locationWithoutHash = () => {
  const { href } = location;
  return href.replace(/#(.*)/g, "");
};

const fetchPage = async (locationUrl, onError) => {
  const html = await loadAsyncPage(locationUrl, onError);
  return html ? pageFromHTML(html) : null;
};

let currentLocation = locationWithoutHash();

const useStaticContent = (initialContent, onContentLoad, onError) => {
  const [staticContent, setStaticContent] = useState(initialContent);

  const fetchCallback = useCallback(async (locationUrl) => {
    currentLocation = locationUrl;
    clearScriptsCache();
    const result = await fetchPage(locationUrl, onError);

    if (result) {
      await swapPageParts(result, onContentLoad);
      setStaticContent(result);
      return true;
    }
    return false;
  }, []);

  return [staticContent, fetchCallback];
};

export const AsyncPageContext = createContext(null);

export const AsyncPageConsumer = AsyncPageContext.Consumer;

export const AsyncPage = ({ children }) => {
  const initialContent = document;

  const history = useHistory();
  const config = useContext(ConfigContext);
  const onLoadCallback = useCallback(() => {
    config.update(window.APP_SETTINGS);
  }, []);
  // These errors cannot be dismissed: the page did not load. The first one stays.
  const [pageError, setPageError] = useState(null);
  const onPageError = useCallback((error) => setPageError((current) => current ?? error), []);
  const [staticContent, fetchStatic] = useStaticContent(initialContent, onLoadCallback, onPageError);

  const onLinkClick = useCallback(async (e) => {
    /**@type {HTMLAnchorElement} */
    const target = e.target.closest("a[href]:not([target]):not([download])");

    if (!isVisitable(target)) return;
    if (target.matches("[data-external]")) return;
    if (e.metaKey || e.ctrlKey) return;

    e.preventDefault();
    const fetched = await fetchStatic(target.href);

    if (fetched) {
      history.push(`${removePrefix(target.pathname)}${target.search}`);
    }
  }, []);

  const onPopState = useCallback(() => {
    // Prevent false positive triggers in case of blocking page transitions
    if (history.isBlocking) return;
    const newLocation = locationWithoutHash();
    const isSameLocation = newLocation === currentLocation;

    if (!isSameLocation) {
      currentLocation = newLocation;
      fetchStatic(newLocation);
    }
  }, []);

  // Fallback in case of blocked transitions
  const onMessage = useCallback((event) => {
    if (event.origin !== window.origin) return;
    if (event.data?.source !== "label-studio") return;
    if (event.data?.payload !== UNBLOCK_HISTORY_MESSAGE) return;
    onPopState();
  }, []);

  // useEffect(onPopState, [location]);

  useEffect(() => {
    document.addEventListener("click", onLinkClick, { capture: true });
    window.addEventListener("popstate", onPopState);
    window.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("click", onLinkClick, { capture: true });
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("message", onMessage);
    };
  }, []);

  return (
    <AsyncPageContext.Provider value={staticContent}>
      {children}
      <ErrorDialog error={pageError} dataTestId="page-error-dialog" />
    </AsyncPageContext.Provider>
  );
};
