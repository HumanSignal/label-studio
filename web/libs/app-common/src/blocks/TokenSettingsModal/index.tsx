import { settingsAtom, TOKEN_SETTINGS_KEY } from "@humansignal/app-common/pages/AccountSettings/atoms";
import type { AuthTokenSettings } from "@humansignal/app-common/pages/AccountSettings/types";
import { stepUpChallengeOf, useAPI } from "@humansignal/core";
import { Message, Spinner } from "@humansignal/ui";
import { useAtomValue } from "jotai";
import { queryClientAtom } from "jotai-tanstack-query";
import { useMemo } from "react";
import { z } from "zod";
import { useStepUp } from "../../components/step-up/step-up-provider";
import {
  Form,
  FormActions,
  FormMessage,
  FormNumberInput,
  FormToggle,
  settingsSaved,
  useAppForm,
  useFormValue,
} from "../../forms";

/** The server caps a personal access token's lifetime at this many days. */
const MAX_TTL = 366;
const MIN_TTL = 10;
const DEFAULT_TTL = 30;

/** With the time-to-live on screen, a token that expires needs a number of days within the allowed range. */
const tokenSettingsSchema = (showTTL: boolean) =>
  z
    .object({
      api_tokens_enabled: z.boolean(),
      legacy_api_tokens_enabled: z.boolean(),
      api_token_ttl_days: z.number().nullable(),
    })
    .superRefine((values, ctx) => {
      // With personal access tokens off the days field is disabled, and a disabled field is not checked.
      if (!showTTL || !values.api_tokens_enabled) return;
      const days = values.api_token_ttl_days;
      const issue = (message: string) => ctx.addIssue({ code: "custom", path: ["api_token_ttl_days"], message });
      if (days === null) issue("Enter the number of days");
      else if (!Number.isInteger(days)) issue("Enter a whole number of days");
      else if (days < MIN_TTL) issue(`Time-to-live must be at least ${MIN_TTL} days`);
      else if (days > MAX_TTL) issue(`Time-to-live cannot exceed ${MAX_TTL} days`);
    });

/** A request error (4xx) comes back to the form, and with it a step-up challenge; a server fault keeps the dialog. */
const isRequestError = (result: any) => (result?.$meta?.status ?? result?.status ?? 500) < 500;

type TokenSettingsModalProps = {
  showTTL?: boolean;
  onSaved?: () => void;
  /** The toast after a save, when the page names it differently from other settings. */
  savedMessage?: string;
};

export const TokenSettingsModal = ({ showTTL, onSaved, savedMessage }: TokenSettingsModalProps) => {
  const settings = useAtomValue(settingsAtom);
  if (settings.isLoading) {
    return (
      <div className="h-[120px]">
        <Spinner fill />
      </div>
    );
  }
  if (!settings.isSuccess || settings.isError || "error" in settings.data) {
    return <Message variant="negative">Error loading settings.</Message>;
  }
  return (
    <TokenSettingsModalView
      settings={settings.data}
      showTTL={showTTL === true}
      onSaved={onSaved}
      savedMessage={savedMessage}
    />
  );
};

/** The form itself, given the settings it edits. */
export function TokenSettingsModalView({
  settings,
  showTTL,
  onSaved,
  savedMessage,
}: {
  settings: AuthTokenSettings;
  showTTL: boolean;
  onSaved?: () => void;
  savedMessage?: string;
}) {
  const api = useAPI();
  const queryClient = useAtomValue(queryClientAtom);
  const withStepUp = useStepUp();
  const schema = useMemo(() => tokenSettingsSchema(showTTL), [showTTL]);
  const values = useMemo(
    () => ({
      api_tokens_enabled: settings.api_tokens_enabled ?? true,
      legacy_api_tokens_enabled: settings.legacy_api_tokens_enabled ?? false,
      // An organization may still store the old 200-year value; tokens are issued with the capped lifetime.
      api_token_ttl_days: Math.min(settings.api_token_ttl_days ?? DEFAULT_TTL, MAX_TTL),
    }),
    [settings.api_tokens_enabled, settings.legacy_api_tokens_enabled, settings.api_token_ttl_days],
  );

  const form = useAppForm({
    schema,
    values,
    ...settingsSaved,
    ...(savedMessage ? { savedMessage } : {}),
    // Token settings are step-up protected: the request may ask the user to confirm their identity first.
    onSubmit: async ({ api_token_ttl_days, ...toggles }) => {
      const result = await withStepUp("Change API token settings", () =>
        api.callApi("accessTokenUpdateSettings", {
          body: showTTL ? { ...toggles, api_token_ttl_days } : toggles,
          errorFilter: isRequestError,
        }),
      );
      // Still challenged: the user closed the identity check. Nothing was saved and nothing in the form is wrong,
      // so no error is shown; Save stays enabled and asks again.
      return stepUpChallengeOf(result) ? null : result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [TOKEN_SETTINGS_KEY] });
      onSaved?.();
    },
  });

  const tokensEnabled = useFormValue(form, "api_tokens_enabled");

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
        <FormNumberInput
          form={form}
          name="api_token_ttl_days"
          label="Time-to-Live (Personal Access Token only)"
          description="The number of days, after creation, that the token will be valid for. After this time period a user will need to create a new access token"
          layout="horizontal"
          min={MIN_TTL}
          max={MAX_TTL}
          clampTyped={false}
          disabled={!tokensEnabled}
        />
      )}
      <FormMessage />
      <FormActions saveLabel="Save Changes" />
    </Form>
  );
}
