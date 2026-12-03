import { type FormEventHandler, useCallback, useMemo, useRef } from "react";
import { format } from "date-fns";
import { z } from "zod";
import { Button, InputFile, ToastType, Typography, useToast, Avatar } from "@humansignal/ui";
import { getApiInstance } from "@humansignal/core";
import { getAccountSettingsPersonalInfoExtras, useAccountSettingsExtension } from "../extensions";
import { useReportProfileDirty } from "../ProfileDirtyContext";
import styles from "../AccountSettings.module.css";
import { useAuth } from "@humansignal/core/providers/AuthProvider";
import { atomWithMutation } from "jotai-tanstack-query";
import { useAtomValue } from "jotai";
import { Form, FormActions, FormInput, FormMessage, useAppForm } from "../../../forms";

const PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  google: "Google",
  github: "GitHub",
};

/** The fields the user edits, with the label each one shows. */
const EDITABLE = [
  ["first_name", "First Name"],
  ["last_name", "Last Name"],
  ["phone", "Phone"],
] as const;

/** The e-mail and the connected accounts are shown read-only; only the editable fields are checked and sent. */
const profileSchema = (requiredFields: string[]) =>
  z
    .object({
      first_name: z.string(),
      last_name: z.string(),
      phone: z.string(),
      email: z.string(),
      social_accounts: z.array(z.object({ provider: z.string(), since: z.string() })),
    })
    .superRefine((values, ctx) => {
      for (const [name, label] of EDITABLE) {
        if (requiredFields.includes(name) && values[name].trim().length === 0) {
          ctx.addIssue({ code: "custom", path: [name], message: `${label} is required.` });
        }
      }
    });

/** A row of two fields; the form spaces the rows. */
const ROW = "grid grid-cols-1 gap-wide md:grid-cols-2";

function formatProvider(provider: string): string {
  return PROVIDER_DISPLAY_NAMES[provider] ?? provider.charAt(0).toUpperCase() + provider.slice(1);
}

const updateUserAvatarAtom = atomWithMutation(() => ({
  mutationKey: ["update-user"],
  async mutationFn({
    userId,
    body,
    isDelete,
  }: { userId: number; body: FormData; isDelete?: never } | { userId: number; isDelete: true; body?: never }) {
    const api = getApiInstance();
    const method = isDelete ? "deleteUserAvatar" : "updateUserAvatar";
    const response = await api.invoke(
      method,
      {
        pk: userId,
      },
      {
        body,
        headers: {
          "Content-Type": "multipart/form-data",
        },
        errorFilter: () => true,
      },
    );
    return response;
  },
}));

export const PersonalInfo = () => {
  const toast = useToast();
  const { user, refetch: refetchUser, isLoading: userInProgress, update: updateUser } = useAuth();
  const updateUserAvatar = useAtomValue(updateUserAvatarAtom);
  const { requiredProfileFields = [] } = useAccountSettingsExtension();
  const isFieldRequired = (key: string) => requiredProfileFields.includes(key);
  const schema = useMemo(() => profileSchema(requiredProfileFields), [requiredProfileFields]);
  const values = useMemo(
    () => ({
      first_name: user?.first_name ?? "",
      last_name: user?.last_name ?? "",
      phone: user?.phone ?? "",
      email: user?.email ?? "",
      social_accounts: (user?.social_accounts ?? []).map((account) => ({
        provider: formatProvider(account.provider),
        since: format(new Date(account.date_joined), "dd MMM yyyy"),
      })),
    }),
    [user],
  );

  const form = useAppForm({
    schema,
    values,
    onSubmit: async ({ first_name, last_name, phone }) => {
      const response = await updateUser({ first_name, last_name, phone });
      refetchUser();
      return response;
    },
  });

  // Report unsaved changes to the page-level guard (the photo saves at once, so it is not part of the form).
  const { reset } = form;
  const discardChanges = useCallback(() => reset(), [reset]);
  useReportProfileDirty(form.isDirty, discardChanges);

  const extras = getAccountSettingsPersonalInfoExtras();
  const canDeleteAvatar = Boolean(user?.avatar);
  const avatarRef = useRef<HTMLInputElement>(null);
  const fileChangeHandler: FormEventHandler<HTMLInputElement> = useCallback(
    async (e) => {
      if (!user) return;

      const input = e.currentTarget as HTMLInputElement;
      const body = new FormData();
      body.append("avatar", input.files?.[0] ?? "");
      const response = await updateUserAvatar.mutateAsync({
        body,
        userId: user.id,
      });

      if (!response.$meta.ok) {
        toast?.show({ message: response?.response?.detail ?? "Error updating avatar", type: ToastType.error });
      } else {
        refetchUser();
      }
      input.value = "";
    },
    [user?.id],
  );

  const deleteUserAvatar = async () => {
    if (!user) return;
    await updateUserAvatar.mutateAsync({ userId: user.id, isDelete: true });
    refetchUser();
  };

  return (
    <div className={styles.section} id="personal-info">
      <div className={styles.sectionContent}>
        <div className={styles.profilePhotoRow}>
          <Avatar user={user} isInProgress={userInProgress} size="larger" className={styles.userPic} />
          <div className={`${styles.sectionContent} ${styles.profilePhotoControls}`}>
            <Typography className={styles.profilePhotoLabel} variant="label" size="medium">
              Profile Photo
            </Typography>
            <InputFile
              className={styles.profilePhotoUpload}
              name="avatar"
              onChange={fileChangeHandler}
              accept="image/png, image/jpeg, image/jpg"
              ref={avatarRef}
            />
          </div>
          {canDeleteAvatar && (
            <Button
              className={styles.profilePhotoDelete}
              type="button"
              variant="negative"
              look="outlined"
              size="medium"
              onClick={deleteUserAvatar}
            >
              Delete Photo
            </Button>
          )}
        </div>
        <Form form={form}>
          <div className={ROW}>
            <FormInput form={form} name="first_name" label="First Name" required={isFieldRequired("first_name")} />
            <FormInput form={form} name="last_name" label="Last Name" required={isFieldRequired("last_name")} />
          </div>
          <div className={ROW}>
            <FormInput form={form} name="email" label="E-mail" type="email" readOnly />
            <FormInput form={form} name="phone" label="Phone" type="tel" required={isFieldRequired("phone")} />
          </div>
          {values.social_accounts.map((account, index) => (
            <div className={ROW} key={account.provider}>
              <FormInput form={form} name={`social_accounts.${index}.provider`} label="Connected Account" readOnly />
              <FormInput form={form} name={`social_accounts.${index}.since`} label="Connected Since" readOnly />
            </div>
          ))}
          {extras.length > 0 && (
            // An extra may render nothing for this user: an empty row takes no space.
            <div className={`${ROW} empty:hidden`}>
              {extras.map((PersonalInfoExtra, index) => (
                <PersonalInfoExtra key={index} />
              ))}
            </div>
          )}
          <FormMessage />
          <FormActions />
        </Form>
      </div>
    </div>
  );
};
