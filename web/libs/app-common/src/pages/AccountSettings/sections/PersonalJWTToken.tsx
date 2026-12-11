import { atomWithMutation, atomWithQuery, queryClientAtom } from "jotai-tanstack-query";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { getApiInstance, useCopyText } from "@humansignal/core";
import { useStepUp, type WithStepUp } from "../../../components/step-up/step-up-provider";
import {
  Button,
  ConfirmDialog,
  type ConfirmDialogContent,
  Input,
  Message,
  ModalWindow,
  Spinner,
  Tooltip,
  Typography,
} from "@humansignal/ui";

type Token = {
  token: string;
  expires_at: string;
};

const ACCESS_TOKENS_QUERY_KEY = ["access-tokens"];

// list all existing API tokens
const tokensListAtom = atomWithQuery(() => ({
  queryKey: ACCESS_TOKENS_QUERY_KEY,
  async queryFn() {
    const api = getApiInstance();
    const tokens = await api.invoke("accessTokenList");
    if (!tokens.$meta.ok) {
      console.error(tokens.error);
      return [];
    }

    return tokens as Token[];
  },
}));

// despite the name, gets user's access token
const refreshTokenAtom = atomWithMutation((get) => {
  const queryClient = get(queryClientAtom);
  return {
    mutationKey: ["refresh-token"],
    async mutationFn(withStepUp: WithStepUp) {
      const api = getApiInstance();
      const token = await withStepUp("Create an access token", () => api.invoke("accessTokenGetRefreshToken"));
      if (!token.$meta.ok) {
        console.error(token.error);
        return "";
      }
      return token.token;
    },
    onSettled() {
      queryClient.invalidateQueries({ queryKey: ACCESS_TOKENS_QUERY_KEY });
    },
  };
});

const revokeTokenAtom = atomWithMutation((get) => {
  const queryClient = get(queryClientAtom);
  return {
    mutationKey: ["revoke"],
    async mutationFn({ token }: { token: string }) {
      const api = getApiInstance();
      await api.invoke("accessTokenRevoke", null, {
        params: {},
        body: {
          refresh: token,
        },
      });
    },
    // Optimistic update
    async onMutate({ token }: { token: string }) {
      // Cancel all ongoing queries so we can override the data they hold
      await queryClient.cancelQueries({ queryKey: ACCESS_TOKENS_QUERY_KEY });
      // Getting currently cached data of a specific query
      const previousTokens = queryClient.getQueryData(ACCESS_TOKENS_QUERY_KEY) as Token[];
      // We need to keep everything but one token that we just deleted
      const filtered = previousTokens.filter((t) => t.token !== token);
      // We now optimistically override data inside the query
      queryClient.setQueryData(ACCESS_TOKENS_QUERY_KEY, (_old: Token[]) => filtered as Token[]);
      return { previousTokens };
    },
    onError: (_err, _newTodo, context) => {
      // If error, reset query to its previous state (without changes from `onMutate`)
      queryClient.setQueryData(ACCESS_TOKENS_QUERY_KEY, context?.previousTokens);
    },
    onSettled() {
      // Reload query from remote if deletion went ok
      queryClient.invalidateQueries({
        queryKey: ACCESS_TOKENS_QUERY_KEY,
      });
    },
  };
});

export function PersonalJWTToken() {
  const [pendingConfirm, setPendingConfirm] = useState<ConfirmDialogContent | null>(null);
  const [dialogOpened, setDialogOpened] = useState(false);
  const tokens = useAtomValue(tokensListAtom);
  const revokeToken = useAtomValue(revokeTokenAtom);
  const createToken = useAtomValue(refreshTokenAtom);
  const queryClient = useAtomValue(queryClientAtom);

  const revoke = useCallback(
    async (token: string) => {
      setPendingConfirm({
        title: "Revoke Token",
        children: `Are you sure you want to delete this access token? Any application using this token will need a new token to be able to access ${
          window?.APP_SETTINGS?.app_name || "Label Studio"
        }`,
        okText: "Revoke",
        buttonLook: "negative",
        onOk: async () => {
          await revokeToken.mutateAsync({ token });
        },
      });
    },
    [revokeToken],
  );

  const disallowAddingTokens = useMemo(() => {
    return createToken.isPending || tokens.isLoading || (tokens.data?.length ?? 0) > 0;
  }, [createToken.isPending, tokens.isLoading, tokens.data]);

  function openDialog() {
    if (dialogOpened) return;
    setDialogOpened(true);
  }

  function closeDialog() {
    setDialogOpened(false);
    queryClient.invalidateQueries({ queryKey: ACCESS_TOKENS_QUERY_KEY });
  }

  return (
    <div className="flex flex-col gap-base">
      {tokens.isLoading ? (
        <Spinner />
      ) : tokens.isSuccess && tokens.data && tokens.data.length ? (
        <div className="flex flex-col gap-tight">
          <Typography variant="label" size="medium">
            Access Token
          </Typography>
          {tokens.data.map((token, index) => (
            <div
              key={`${token.expires_at}${index}`}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-base"
            >
              <Typography variant="body" size="medium">
                {token.expires_at
                  ? `Expires on ${format(new Date(token.expires_at), "MMM dd, yyyy HH:mm")}`
                  : "Personal access token"}
              </Typography>
              <Typography variant="body" size="medium" className="truncate text-neutral-content-subtlest">
                {token.token}
              </Typography>
              <Button variant="negative" look="outlined" onClick={() => revoke(token.token)}>
                Revoke
              </Button>
            </div>
          ))}
        </div>
      ) : tokens.isError ? (
        <Message variant="negative">Unable to load tokens list</Message>
      ) : null}
      <Tooltip title="You can only have one active token" disabled={!disallowAddingTokens}>
        <div className="w-max">
          <Button disabled={disallowAddingTokens || dialogOpened} onClick={openDialog}>
            Create New Token
          </Button>
        </div>
      </Tooltip>
      <ConfirmDialog
        {...pendingConfirm}
        open={pendingConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setPendingConfirm(null);
        }}
      />
      <ModalWindow
        open={dialogOpened}
        onOpenChange={(open) => !open && closeDialog()}
        title="New Auth Token"
        size="medium"
        closeOnScrimClick={false}
        dataTestId="new-auth-token-modal"
      >
        {dialogOpened && <CreateTokenForm />}
      </ModalWindow>
    </div>
  );
}

function CreateTokenForm() {
  const { data, mutate: createToken } = useAtomValue(refreshTokenAtom);
  const withStepUp = useStepUp();
  const [copy, copied] = useCopyText({ defaultText: data ?? "" });

  useEffect(() => {
    createToken(withStepUp);
  }, []);

  return (
    <div className="flex flex-col gap-base">
      <Typography variant="body" size="medium">
        Copy your new access token from below and keep it secure.
      </Typography>

      <div className="flex w-full items-end gap-tight">
        <div className="min-w-0 flex-1">
          <Input label="Access Token" readOnly value={data ?? ""} />
        </div>
        <Button onClick={() => copy()} disabled={copied} variant="neutral" look="outlined">
          {copied ? "Copied!" : "Copy"}
        </Button>
      </div>

      {data?.expires_at && (
        <div className="flex flex-col gap-tightest">
          <Typography variant="label" size="medium">
            Token Expiry Date
          </Typography>
          <Typography variant="body" size="medium">
            {format(new Date(data?.expires_at), "MMM dd, yyyy HH:mm z")}
          </Typography>
        </div>
      )}

      <Message variant="warning" title="Manage your access tokens securely">
        Do not share this key with anyone. If you suspect any keys have been compromised, you should revoke them and
        create new ones.
      </Message>
    </div>
  );
}
