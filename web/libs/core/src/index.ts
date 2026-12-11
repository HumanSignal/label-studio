import * as ff from "./lib/utils/feature-flags/ff";

export * from "./lib/Tour";
export * from "./lib/topbar";
export * from "./lib/preview";
export * from "./lib/utils/analytics";
export * from "./lib/utils/urlJSON";
export * from "./lib/utils/parseLocationSearch";
export * from "./lib/utils/helpers";
export * from "./lib/utils/validation-errors";
export * from "./lib/utils/string";
export * from "./lib/utils/css-color-names";
export * from "./lib/utils/debounce";
export * from "./lib/utils/streamDebugLog";
export * from "./lib/utils/lodash-replacements";
export * from "./lib/utils/bem";
export * from "./lib/utils/visitedProjects";
export * from "./lib/utils/billing";
export * from "./lib/utils/user-role";
export * from "./lib/utils/step-up";
export * from "./hooks/useAbortController";
export * from "./hooks/useResolveUser";
export * from "./lib/hooks/useCopyText";
export * from "./hooks/usePageTitle";

// API Provider
export {
  ApiProvider,
  ApiContext,
  useAPI,
  errorFormatter,
} from "./providers/api-provider";
export {
  createApiInstance,
  getApiInstance,
  resetApiInstance,
  API,
} from "./lib/api-provider/api-instance";
export type {
  ApiCallOptions,
  ApiContextType,
  FormattedError,
  ErrorHandlerOptions,
  ApiProviderConfig,
} from "./lib/api-provider/types";

export { ff };

// Image cache for shared use across editor and datamanager
export { imageCache } from "./lib/utils/ImageCache";

// Annotation cache invalidation for shared use across editor and datamanager
export {
  ANNOTATION_DETAIL_TASK_SCOPE,
  annotationKeys,
  invalidateAnnotationCache,
  invalidateAnnotationCachesForTask,
  invalidateTaskAgreementCache,
} from "./lib/utils/annotation-cache";

// FIT-720: Lazy annotation stub hydration (editor + datamanager)
export { annotationNeedsHydration, applyAnnotationHydrationFromApi } from "./lib/utils/annotationLazyHydration";

// FIT-2442: Telemetry SDK & iFrame Relay
export * from "./telemetry";
