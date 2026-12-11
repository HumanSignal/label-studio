import { useMemo } from "react";
import { useAPI } from "@humansignal/core";
import type { ProviderConfig } from "../types/common";
import { requestBody, type StorageTarget, type StorageValues } from "../values";

type UseStorageApiProps = {
  target?: StorageTarget;
  storage?: StorageValues;
  project?: unknown;
  providers: Record<string, ProviderConfig>;
};

type ApiResult = { $meta?: { ok?: boolean; status?: number }; id?: number; files?: unknown[] } | null;

/**
 * A validation error (400) is shown by the form. Everything else keeps the app's global handling, which also
 * signs out a deactivated user (403) and leaves a storage that no longer exists (404).
 */
const errorFilter = (result: any) => result?.$meta?.status === 400;

export const isOk = (result: unknown) => Boolean((result as ApiResult)?.$meta?.ok);

/** The wizard's requests. Each resolves with the API result, which the form reads for errors. */
export const useStorageApi = ({ target, storage, project, providers }: UseStorageApiProps) => {
  const api = useAPI();

  return useMemo(() => {
    const body = (values: StorageValues) => requestBody(values, providers[values.provider], storage);

    return {
      test: (values: StorageValues): Promise<ApiResult> =>
        api.callApi("validateStorage", {
          params: { target, type: values.provider },
          body: body(values),
          errorFilter,
        }) as Promise<ApiResult>,

      preview: (values: StorageValues): Promise<ApiResult> =>
        api.callApi("storageFiles", {
          params: { target, type: values.provider },
          body: storage ? { ...body(values), limit: 30 } : body(values),
          errorFilter,
        }) as Promise<ApiResult>,

      /** Saves the storage; with `sync`, an import storage starts syncing once it is saved. */
      save: async (values: StorageValues, sync: boolean): Promise<ApiResult> => {
        const result = (await api.callApi(storage ? "updateStorage" : "createStorage", {
          params: { target, type: values.provider, project, pk: storage?.id },
          body: body(values),
          errorFilter,
        })) as ApiResult;

        if (sync && isOk(result) && target !== "export" && result?.id) {
          try {
            await api.callApi("syncStorage", { params: { target, type: values.provider, pk: result.id } });
          } catch (error) {
            // The storage is saved: a sync that could not start does not undo that.
            console.error("Failed to auto-sync storage:", error);
          }
        }
        return result;
      },
    };
  }, [api, target, storage, project, providers]);
};
