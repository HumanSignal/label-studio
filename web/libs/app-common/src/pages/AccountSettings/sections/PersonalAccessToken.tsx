import { useCopyText, withBasePath } from "@humansignal/core";
import { sameOriginFetch } from "@humansignal/core/lib/api-proxy/same-origin-fetch";
import { ArrowSquareOutIcon, CopyIcon } from "@humansignal/icons";
import { Button, Field, Input, TextArea, Typography } from "@humansignal/ui";
import { atom, useAtomValue } from "jotai";
import { atomWithMutation } from "jotai-tanstack-query";
import { useStepUp, type WithStepUp } from "../../../components/step-up/step-up-provider";

// The token is a credential: it is shown on request, after the user confirms their identity
const revealTokenAtom = atomWithMutation(() => ({
  mutationKey: ["access-token"],
  mutationFn: async (withStepUp: WithStepUp) => {
    const result = await withStepUp("Show your access token", () =>
      sameOriginFetch(withBasePath("/api/current-user/token")),
    );
    return result.ok ? result.json() : {};
  },
}));

const resetTokenAtom = atomWithMutation(() => ({
  mutationKey: ["reset-token"],
  mutationFn: async (withStepUp: WithStepUp) => {
    const result = await withStepUp("Reset your access token", () =>
      sameOriginFetch(withBasePath("/api/current-user/reset-token/"), {
        method: "post",
      }),
    );
    return result.ok ? result.json() : {};
  },
}));

const currentTokenAtom = atom((get) => {
  const revealedToken = get(revealTokenAtom).data?.token;
  const resetToken = get(resetTokenAtom).data?.token;

  return resetToken ?? revealedToken;
});

const curlStringAtom = atom((get) => {
  const currentToken = get(currentTokenAtom) ?? "<your access token>";
  const curlString = `curl -X GET ${location.origin}${withBasePath("/api/projects/")} -H 'Authorization: Token ${currentToken}'`;
  return curlString;
});

export const PersonalAccessToken = () => {
  const token = useAtomValue(currentTokenAtom);
  const withStepUp = useStepUp();
  const reveal = useAtomValue(revealTokenAtom);
  const reset = useAtomValue(resetTokenAtom);
  const curl = useAtomValue(curlStringAtom);
  const [copyToken, tokenCopied] = useCopyText({ defaultText: token });
  const [copyCurl, curlCopied] = useCopyText({ defaultText: curl });

  return (
    <div id="personal-access-token">
      <div className="flex flex-col gap-wide">
        <div className="flex w-full items-end justify-between gap-tight">
          <div className="min-w-0 flex-1">
            <Input name="token" label="Access Token" readOnly value={token ?? "••••••••••••••••"} />
          </div>
          {!token && (
            <Button
              variant="primary"
              look="outlined"
              onClick={() => reveal.mutate(withStepUp)}
              waiting={reveal.isPending}
              data-testid="access-token-show"
            >
              Show
            </Button>
          )}
          <Button
            leading={<CopyIcon />}
            onClick={() => copyToken()}
            disabled={!token || tokenCopied}
            variant="primary"
            look="outlined"
            className="w-[116px]"
          >
            {tokenCopied ? "Copied!" : "Copy"}
          </Button>
          <Button variant="negative" look="outlined" onClick={() => reset.mutate(withStepUp)}>
            Reset
          </Button>
        </div>
        <Field id="example-curl" label="Example CURL Request" wired>
          <div className="flex w-full items-start justify-between gap-tight">
            <div className="min-w-0 flex-1">
              <TextArea
                id="example-curl"
                name="example-curl"
                rows={3}
                resize="none"
                readOnly
                value={curl ?? ""}
                data-testid="example-curl-textarea"
              />
            </div>
            <Button
              leading={<CopyIcon />}
              onClick={() => copyCurl()}
              disabled={curlCopied}
              variant="primary"
              look="outlined"
              className="w-[116px]"
              data-testid="example-curl-copy"
            >
              {curlCopied ? "Copied!" : "Copy"}
            </Button>
          </div>
        </Field>
      </div>
    </div>
  );
};

export function PersonalAccessTokenDescription() {
  return (
    <Typography>
      Authenticate with our API using your personal access token.
      {!window.APP_SETTINGS?.whitelabel_is_active && (
        <>
          {" "}
          See{" "}
          <a
            href="https://labelstud.io/guide/api.html"
            target="_blank"
            rel="noreferrer"
            className="inline-flex gap-tighter"
          >
            Docs <ArrowSquareOutIcon size={20} />
          </a>
        </>
      )}
    </Typography>
  );
}
