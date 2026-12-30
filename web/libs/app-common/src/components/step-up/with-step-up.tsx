import { type StepUpChallenge, stepUpChallengeOf, stepUpChallengeOfResponse, withBasePath } from "@humansignal/core";
import { sameOriginFetch } from "@humansignal/core/lib/api-proxy/same-origin-fetch";
import { Button, ModalWindow, Typography } from "@humansignal/ui";
import { z } from "zod";
import { FormActions, FormInput, FormMessage, FormModal, requiredText, useAppForm } from "../../forms";

/** Asks the user to confirm their identity. Resolves true once confirmed, false when they cancel. */
export type ConfirmIdentity = (action: string, challenge: StepUpChallenge) => Promise<boolean>;

/**
 * Runs a request that the server may answer with a step-up challenge
 * (services/lso/label_studio/users/step_up.py), for an action the user has just asked for.
 *
 * On a challenge it asks the user to confirm their identity for `action`, then retries the request
 * once. When the user cancels, the challenged result is returned as it is, so the caller handles
 * it like any other failed request.
 *
 * Components do not call this: they take `withStepUp` from `useStepUp()`, which shows the dialog.
 */
export async function runWithStepUp<T>(
  action: string,
  request: () => Promise<T>,
  confirmIdentity: ConfirmIdentity,
): Promise<T> {
  const result = await request();
  const challenge = result instanceof Response ? await stepUpChallengeOfResponse(result) : stepUpChallengeOf(result);
  if (!challenge) return result;
  return (await confirmIdentity(action, challenge)) ? request() : result;
}

/** The sign-in URL for an SSO step-up, returning to the current page afterwards. */
export function reauthenticateHref(reauthenticateUrl: string, location: Location = window.location) {
  const url = new URL(reauthenticateUrl, location.origin);
  url.searchParams.set("next", `${location.pathname}${location.search}${location.hash}`);
  return `${url.pathname}${url.search}`;
}

const passwordSchema = z.object({ current_password: requiredText("Enter your password") });

/** Checks the password. A refusal comes back as a failed result, so the form shows it on the field or below it. */
async function verifyPassword({ current_password }: z.infer<typeof passwordSchema>) {
  const response = await sameOriginFetch(withBasePath("/api/current-user/step-up"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ current_password }),
  });
  if (response.ok) return;
  const body = await response.json().catch(() => ({}));
  return {
    $meta: { ok: false, status: response.status },
    response: { detail: "Could not confirm your password", ...body },
  };
}

type StepUpDialogProps = {
  action: string;
  challenge: StepUpChallenge;
  onDone: (confirmed: boolean) => void;
};

const CancelButton = ({ onDone }: { onDone: (confirmed: boolean) => void }) => (
  <Button type="button" look="outlined" variant="neutral" onClick={() => onDone(false)} data-testid="step-up-cancel">
    Cancel
  </Button>
);

const windowProps = (onDone: (confirmed: boolean) => void) => ({
  open: true,
  placement: "center" as const,
  size: "small" as const,
  title: "Confirm it's you",
  // A password manager draws its icon and menu over the field, outside the dialog: neither focus moving there
  // nor a click on them may close it. Cancel, the close button and Escape still do.
  closeOnFocusOutside: false,
  closeOnScrimClick: false,
  onOpenChange: (open: boolean) => !open && onDone(false),
});

const Prompt = ({ action, hint }: { action: string; hint: string }) => (
  <Typography variant="body" size="small">
    <strong>{action}</strong>. {hint}
  </Typography>
);

/**
 * SSO users confirm by signing in again with their identity provider, then come back to this page. A user whose
 * identity provider does not count for this action, and who has no password, is sent to set one.
 */
const SignInAgain = ({ action, challenge, onDone }: StepUpDialogProps) => (
  <ModalWindow
    {...windowProps(onDone)}
    footer={
      <div className="flex justify-end gap-tight">
        <CancelButton onDone={onDone} />
        <Button
          onClick={() => window.location.assign(reauthenticateHref(challenge.reauthenticate_url))}
          data-testid="step-up-confirm"
        >
          {challenge.set_password ? "Set a Password" : "Sign In Again"}
        </Button>
      </div>
    }
  >
    <Prompt
      action={action}
      hint={
        challenge.set_password
          ? "This needs your Label Studio password, and your account has none yet. Set one by email, sign in as usual, then try again."
          : "Sign in again to continue. You will come back to this page."
      }
    />
  </ModalWindow>
);

/** Password users confirm in place. */
const ConfirmPassword = ({ action, onDone }: Omit<StepUpDialogProps, "challenge">) => {
  const form = useAppForm({
    schema: passwordSchema,
    defaultValues: { current_password: "" },
    onSubmit: verifyPassword,
    onSuccess: () => onDone(true),
  });

  return (
    <FormModal
      form={form}
      {...windowProps(onDone)}
      gap="base"
      actions={
        <FormActions saveLabel="Confirm" data-testid="step-up-confirm">
          <CancelButton onDone={onDone} />
        </FormActions>
      }
    >
      <Prompt action={action} hint="Enter your password to continue." />
      <FormInput
        form={form}
        name="current_password"
        type="password"
        label="Password"
        autoComplete="current-password"
        autoFocus
        data-testid="step-up-password"
      />
      {form.formError && (
        <div data-testid="step-up-error">
          <FormMessage />
        </div>
      )}
    </FormModal>
  );
};

export const StepUpDialog = (props: StepUpDialogProps) =>
  props.challenge.method === "reauthenticate" ? (
    <SignInAgain {...props} />
  ) : (
    <ConfirmPassword action={props.action} onDone={props.onDone} />
  );
