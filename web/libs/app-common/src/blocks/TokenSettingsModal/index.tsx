import { settingsAtom, TOKEN_SETTINGS_KEY } from "@humansignal/app-common/pages/AccountSettings/atoms";
import type { AuthTokenSettings } from "@humansignal/app-common/pages/AccountSettings/types";
import { useAPI } from "@humansignal/core";
import { Message } from "@humansignal/ui";
import { useAtomValue } from "jotai";
import { queryClientAtom } from "jotai-tanstack-query";
import { useMemo } from "react";
import { z } from "zod";
import { useStepUp } from "../../components/step-up/step-up-provider";
import { Form, FormActions, FormMessage, FormNumberInput, FormToggle, useAppForm, useFormValue } from "../../forms";

/** The API has no "never": a token that does not expire lives for 200 years. */
const NEVER_EXPIRES_TTL = 200 * 365;
const MIN_TTL = 10;
const DEFAULT_TTL = 30;

/** With the time-to-live on screen, a token that expires needs a number of days within the allowed range. */
const tokenSettingsSchema = (showTTL: boolean) =>
  z
    .object({
      api_tokens_enabled: z.boolean(),
      legacy_api_tokens_enabled: z.boolean(),
      never_expires: z.boolean(),
      api_token_ttl_days: z.number().nullable(),
    })
    .superRefine((values, ctx) => {
      // With personal access tokens off the days field is disabled, and a disabled field is not checked.
      if (!showTTL || values.never_expires || !values.api_tokens_enabled) return;
      const days = values.api_token_ttl_days;
      const issue = (message: string) => ctx.addIssue({ code: "custom", path: ["api_token_ttl_days"], message });
      if (days === null) issue("Enter the number of days");
      else if (!Number.isInteger(days)) issue("Enter a whole number of days");
      else if (days < MIN_TTL) issue(`Time-to-live must be at least ${MIN_TTL} days`);
      else if (days > NEVER_EXPIRES_TTL) issue(`Time-to-live cannot exceed ${NEVER_EXPIRES_TTL} days`);
    });

/** A request error (4xx) comes back to the form, and with it a step-up challenge; a server fault keeps the dialog. */
const isRequestError = (result: any) => (result?.$meta?.status ?? result?.status ?? 500) < 500;

export const TokenSettingsModal = ({ showTTL, onSaved }: { showTTL?: boolean; onSaved?: () => void }) => {
  const settings = useAtomValue(settingsAtom);
  if (!settings.isSuccess || settings.isError || "error" in settings.data) {
    return <Message variant="negative">Error loading settings.</Message>;
  }
  return <TokenSettingsModalView settings={settings.data} showTTL={showTTL === true} onSaved={onSaved} />;
};

/** The form itself, given the settings it edits. */
export function TokenSettingsModalView({
  settings,
  showTTL,
  onSaved,
}: {
  settings: AuthTokenSettings;
  showTTL: boolean;
  onSaved?: () => void;
}) {
  const api = useAPI();
  const queryClient = useAtomValue(queryClientAtom);
  const withStepUp = useStepUp();
  const schema = useMemo(() => tokenSettingsSchema(showTTL), [showTTL]);
  const values = useMemo(
    () => ({
      api_tokens_enabled: settings.api_tokens_enabled ?? true,
      legacy_api_tokens_enabled: settings.legacy_api_tokens_enabled ?? false,
      never_expires: settings.api_token_ttl_days === NEVER_EXPIRES_TTL,
      api_token_ttl_days: settings.api_token_ttl_days ?? DEFAULT_TTL,
    }),
    [settings.api_tokens_enabled, settings.legacy_api_tokens_enabled, settings.api_token_ttl_days],
  );

  const form = useAppForm({
    schema,
    values,
    // Token settings are step-up protected: the request may ask the user to confirm their identity first.
    onSubmit: ({ never_expires, api_token_ttl_days, ...toggles }) =>
      withStepUp("Change API token settings", () =>
        api.callApi("accessTokenUpdateSettings", {
          body: showTTL
            ? { ...toggles, api_token_ttl_days: never_expires ? NEVER_EXPIRES_TTL : api_token_ttl_days }
            : toggles,
          errorFilter: isRequestError,
        }),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [TOKEN_SETTINGS_KEY] });
      onSaved?.();
    },
  });

  const tokensEnabled = useFormValue(form, "api_tokens_enabled");
  const neverExpires = useFormValue(form, "never_expires");

  return (
    <Form form={form}>
      <FormToggle
        form={form}
        name="api_tokens_enabled"
        label="Personal Access Tokens"
        description="Enable increased token authentication security"
      />
      <FormToggle
        form={form}
        name="legacy_api_tokens_enabled"
        label="Legacy Tokens"
        description="Enable legacy access tokens, these do not expire"
      />
      {showTTL && (
        <>
          <FormToggle
            form={form}
            name="never_expires"
            label="Never expires"
            description="Personal Access Tokens will not expire"
            disabled={!tokensEnabled}
          />
          {!neverExpires && (
            <FormNumberInput
              form={form}
              name="api_token_ttl_days"
              label="Time-to-Live (Personal Access Token only)"
              description="The number of days, after creation, that the token will be valid for. After this time period a user will need to create a new access token"
              min={MIN_TTL}
              max={NEVER_EXPIRES_TTL}
              clampTyped={false}
              disabled={!tokensEnabled}
            />
          )}
        </>
      )}
      <FormMessage />
      <FormActions saveLabel="Save Changes" />
    </Form>
  );
}
