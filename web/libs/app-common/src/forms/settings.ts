/** What every settings page shows after a save, kit form or not. */
export const SETTINGS_SAVED_MESSAGE = "Settings saved successfully";

/**
 * Spread into `useAppForm` on a settings form: the save is confirmed with the settings toast, next to the green
 * Saved of `FormActions`.
 */
export const settingsSaved = { savedMessage: SETTINGS_SAVED_MESSAGE } as const;
