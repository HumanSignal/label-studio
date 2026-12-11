import type { ComponentType } from "react";
import type { AppForm, FormValues } from "./use-app-form";

/** `onSave` resolves to true when the save went through and the user may leave. */
export type LeaveGuardComponent = ComponentType<{ hasChanges: boolean; onSave: () => Promise<boolean> }>;

let Guard: LeaveGuardComponent | null = null;

/**
 * The dialog and the router blocker belong to the app, which registers them once at startup.
 * A form asks for the guard with `leaveGuard: true`.
 */
export function registerLeaveGuard(component: LeaveGuardComponent | null) {
  Guard = component;
}

/** Asks to save, discard or stay when the user leaves a form that has unsaved changes. */
export function LeaveGuard({ form }: { form: AppForm<FormValues, unknown> }) {
  if (!Guard) return null;
  // An invalid or failed form resolves to false and keeps the user here.
  return <Guard hasChanges={form.isDirty} onSave={form._kit.save} />;
}
