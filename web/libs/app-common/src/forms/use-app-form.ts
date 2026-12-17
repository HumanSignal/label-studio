import {
  type BaseSyntheticEvent,
  type MutableRefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type Control,
  type DefaultValues,
  type FieldArrayPath,
  type FieldArray,
  type FieldErrors,
  type FieldPath,
  type FieldPathByValue,
  type FieldPathValue,
  type FieldValues,
  type Resolver,
  useFieldArray,
  useForm,
  useWatch,
} from "react-hook-form";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { ApiContext, type ApiContextType } from "@humansignal/core";
import { ToastContext, ToastType } from "@humansignal/ui";
import { failureText, isFailure, isRequestError, readServerErrors } from "./server-errors";

/** Any Standard Schema validator (zod, Valibot, ArkType). The kit never imports a schema library. */
export type FormSchema<TIn, TOut> = {
  readonly "~standard": { readonly types?: { readonly input: TIn; readonly output: TOut } | undefined };
};

/** The values a form holds: an object keyed by field name. */
export type FormValues = FieldValues;
/** A field name of the form, including dot paths into nested objects. */
export type FieldName<TIn extends FormValues> = FieldPath<TIn>;
/** The field names whose value has the type `V`. */
export type FieldNameOf<TIn extends FormValues, V> = FieldPathByValue<TIn, V>;
/** The type of the value at a field name. */
export type FieldValue<TIn extends FormValues, N extends FieldName<TIn>> = FieldPathValue<TIn, N>;

export type AppFormOptions<TIn extends FormValues, TOut> = {
  schema: FormSchema<TIn, TOut>;
  /** The record the form edits. The form follows it when it changes. */
  values?: NoInfer<TIn>;
  /** Starting values for a form that creates something. */
  defaultValues?: NoInfer<TIn>;
  /** API method name. Use this or `onSubmit`. */
  action?: string;
  /** Params for the API method. */
  params?: Record<string, unknown>;
  /** Shapes the request body from the validated values, for an API that wants them nested or with fixed keys. */
  prepareData?: (data: TOut) => Record<string, unknown>;
  /** Custom submit. Return the API result to have its validation errors placed on the fields. */
  onSubmit?: (data: TOut) => unknown;
  onSuccess?: (response: unknown, data: TOut) => void;
  onError?: (result: unknown) => void;
  /**
   * For an API that answers success but says in the body that it saved nothing: returns that message, which the
   * form shows in FormMessage as a failed save, or null when the save went through.
   */
  failureMessage?: (response: unknown) => string | null | undefined;
  /** A toast shown after each successful save. */
  savedMessage?: string;
  /**
   * Runs instead of a request when Save is clicked with valid values and nothing changed, such as a modal that
   * closes as Cancel would. Without it Save sends nothing and a toast says there are no changes to save.
   */
  onUnchanged?: () => void;
  /**
   * For a form whose failed saves show in an error toast instead of on the fields and in FormMessage: the message
   * when the server gives no reason. Values the schema refuses still show on their fields.
   */
  errorToast?: string;
  /**
   * Saves on change instead of on a Save button: `true`, or the wait in milliseconds after the last change.
   * One request at a time; a change made during a save is saved next. Fields stay enabled.
   */
  autosave?: boolean | number;
  /** Asks before leaving the page while there are unsaved changes. */
  leaveGuard?: boolean;
};

/**
 * Where the last submit stands. `saved` lasts a moment. A failed save goes back to `idle`: its errors are on the
 * fields and in FormMessage, and the Save button does not repeat them.
 */
export type FormStatus = "idle" | "saving" | "saved";

/** What the kit's own components need from a form. Not for forms to use. */
export type FormInternals<TIn extends FormValues, TOut> = {
  control: Control<TIn, unknown, TOut>;
  /** Names of the fields that are rendered now. */
  onScreen: Set<string>;
  element: MutableRefObject<HTMLFormElement | null>;
  /** Submits and tells whether it was saved: false when invalid or when the request failed. */
  save: () => Promise<boolean>;
  /** What Save and the Enter key run: like `submit`, but valid values with nothing changed send nothing. */
  saveFromButton: (event?: BaseSyntheticEvent) => Promise<void>;
  /** Whether Save sends unchanged values. `FormActions` sets it; a form without one sends them. */
  allowUnchanged: MutableRefObject<boolean>;
  autosave: boolean;
  leaveGuard: boolean;
};

export type AppForm<TIn extends FormValues, TOut = TIn> = {
  /** Validates and submits. `Form` calls it; call it yourself to submit from outside the form. */
  submit: (event?: BaseSyntheticEvent) => Promise<void>;
  /** Back to the starting values, or to the given ones. `keepErrors` keeps the errors on screen, such as a refused save's. */
  reset: (values?: TIn, options?: { keepErrors?: boolean }) => void;
  getValues: () => TIn;
  setValue: <N extends FieldName<TIn>>(name: N, value: FieldValue<TIn, N>) => void;
  setError: (name: FieldName<TIn>, message: string) => void;
  /** Removes the error shown on a field, such as one set with `setError` that a change made out of date. */
  clearError: (name: FieldName<TIn>) => void;
  /** Something differs from the starting values. */
  isDirty: boolean;
  /** A valid submit is waiting for its request. */
  isSubmitting: boolean;
  status: FormStatus;
  /** An error from the last submit that belongs to no field on screen. */
  formError: string | null;
  /** @internal */
  _kit: FormInternals<TIn, TOut>;
};

const AUTOSAVE_DELAY = 500;
const SAVED_FOR = 2000;

/** The fields that have an error, as `[name, message]`, from React Hook Form's nested errors object. */
function invalidMessages(errors: FieldErrors, prefix = "", into: [string, string][] = []) {
  for (const [key, value] of Object.entries(errors)) {
    if (!value) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const message = (value as { message?: unknown }).message;
    if (typeof message === "string") into.push([path, message]);
    else if (typeof value === "object") invalidMessages(value as FieldErrors, path, into);
  }
  return into;
}

/** The toast of a Save with nothing changed. */
export const NO_CHANGES_MESSAGE = "No changes to save";

const sameValues = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** True when any field in React Hook Form's dirty map is marked: its own isDirty can stay false after a pick. */
const anyDirty = (fields: unknown): boolean =>
  fields === true || (typeof fields === "object" && fields !== null && Object.values(fields).some(anyDirty));

const withoutEmpty = (params: Record<string, unknown> = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== null));

/** A value the schema turned into `undefined` (an untouched secret) is not part of the request. */
const withoutUndefined = (data: unknown) =>
  Object.fromEntries(Object.entries(data as Record<string, unknown>).filter(([, value]) => value !== undefined));

const requireApi = (api: ApiContextType | null): ApiContextType => {
  if (!api) throw new Error("A form with an action must be used within an ApiProvider");
  return api;
};

export function useAppForm<TIn extends FormValues, TOut = TIn>(options: AppFormOptions<TIn, TOut>): AppForm<TIn, TOut> {
  const { schema, values, defaultValues } = options;
  const leaveGuard = Boolean(options.leaveGuard);
  const autosaveDelay = options.autosave ? (options.autosave === true ? AUTOSAVE_DELAY : options.autosave) : 0;
  // A form with its own onSubmit needs no API context: it can render outside an ApiProvider (the Data Manager).
  const api = useContext(ApiContext);
  // Read from the context, not through useToast: a form may render where there is no toast host.
  const toast = useContext(ToastContext);
  const latest = useRef(options);
  latest.current = options;

  const auto = useRef({
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    changed: false,
    busy: false,
    inFlight: false,
  });
  // While a change waits to be saved or is being saved, the record must not overwrite it: a response to the
  // previous save updates the record with the value that was sent, not the one the user has now.
  const followed = useRef(values);
  if (!auto.current.changed && !auto.current.inFlight) followed.current = values;
  const target = followed.current;

  const form = useForm<TIn, unknown, TOut>({
    // Built on every render, so a schema that depends on the values validates with its current shape.
    resolver: standardSchemaResolver(schema as never) as Resolver<TIn, unknown, TOut>,
    defaultValues: (values ?? defaultValues) as DefaultValues<TIn> | undefined,
    // Autosave validates while the user types, so it must not move the focus.
    shouldFocusError: !autosaveDelay,
  });

  // The form follows its record itself, so the changes it makes while doing so are not taken for the user's.
  const following = useRef(false);
  const resetQuietly = useCallback(
    (next?: TIn, keepValues = false, keepErrors = false) => {
      following.current = true;
      try {
        form.reset(next, { keepValues, keepErrors });
      } finally {
        following.current = false;
      }
    },
    [form],
  );
  const lastFollowed = useRef(target);
  useEffect(() => {
    if (target === undefined || sameValues(target, lastFollowed.current)) return;
    lastFollowed.current = target;
    resetQuietly(target);
  }, [target, resetQuietly]);
  const { isDirty, isSubmitted } = form.formState;
  const submitted = useRef(isSubmitted);
  submitted.current = isSubmitted;

  const [status, setStatus] = useState<FormStatus>("idle");
  const isSubmitting = status === "saving";
  const [formError, setFormError] = useState<string | null>(null);
  // True while the form's message comes from a rule with no field on screen: the next change clears it.
  const invalidError = useRef(false);
  const onScreen = useRef(new Set<string>()).current;
  const savedTimer = useRef<ReturnType<typeof setTimeout>>();
  const saved = useRef(false);
  const element = useRef<HTMLFormElement | null>(null);

  const showServerErrors = useCallback(
    (result: unknown, reported?: string) => {
      const fallback = latest.current.errorToast;
      if (fallback !== undefined) {
        toast?.show({ message: reported || failureText(result) || fallback, type: ToastType.error });
        return;
      }
      if (reported) {
        setFormError(reported);
        return;
      }
      const { fields, message } = readServerErrors(result, (name) => onScreen.has(name));
      Object.entries(fields).forEach(([name, text], index) => {
        form.setError(name as FieldPath<TIn>, { type: "server", message: text }, { shouldFocus: index === 0 });
      });
      setFormError(message);
    },
    [form, onScreen, toast],
  );

  const submit = useMemo(
    () =>
      form.handleSubmit(
        async (data) => {
          const { action, params, prepareData, onSubmit, onSuccess, onError, savedMessage } = latest.current;
          const sent = form.getValues();
          auto.current.changed = false;
          clearTimeout(savedTimer.current);
          invalidError.current = false;
          setFormError(null);
          setStatus("saving");
          let next: FormStatus = "idle";
          auto.current.inFlight = true;
          try {
            const result = await Promise.resolve()
              .then(() =>
                onSubmit
                  ? onSubmit(data)
                  : requireApi(api).callApi(action ?? "", {
                      params: withoutEmpty(params),
                      body: withoutUndefined(prepareData ? prepareData(data) : data),
                      errorFilter: isRequestError,
                    }),
              )
              .finally(() => {
                // Cleared before onSuccess, so a record it updates right away is followed.
                auto.current.inFlight = false;
              });

            // The API provider returns null once it has shown the error in the global dialog. A custom submit
            // that goes through the provider hands that null back; one that returns nothing has saved.
            const handledGlobally = result === null;
            if (handledGlobally || isFailure(result)) {
              if (!handledGlobally) showServerErrors(result);
              onError?.(result);
              return;
            }
            const reported = latest.current.failureMessage?.(result);
            if (reported) {
              showServerErrors(result, reported);
              onError?.(result);
              return;
            }

            // What was sent is the new starting point. Anything typed since stays, and counts as a change.
            resetQuietly(sent, true);
            next = "saved";
            saved.current = true;
            if (savedMessage) toast?.show({ message: savedMessage });
            onSuccess?.(result, data);
          } catch (error) {
            // A custom submit that throws (a mutation, a fetch) is a failed save like any other.
            showServerErrors(error);
            onError?.(error);
          } finally {
            setStatus(next);
            if (next === "saved") savedTimer.current = setTimeout(() => setStatus("idle"), SAVED_FOR);
          }
        },
        (invalid) => {
          // An invalid value with no field on screen has nowhere to show its message: say it for the form.
          const hidden = invalidMessages(invalid as FieldErrors).filter(([name]) => !onScreen.has(name));
          invalidError.current = hidden.length > 0;
          setFormError(invalidError.current ? hidden.map(([, message]) => message).join(" ") : null);
        },
      ),
    [api, form, showServerErrors, toast, onScreen, resetQuietly],
  );

  const allowUnchanged = useRef(true);
  const dirty = useRef(isDirty);
  dirty.current = isDirty;
  const saveFromButton = useCallback(
    async (event?: BaseSyntheticEvent) => {
      if (allowUnchanged.current || dirty.current || anyDirty(form.formState.dirtyFields)) return submit(event);
      // Stopped before the wait, or the browser would submit the form element itself.
      event?.preventDefault?.();
      if (!(await form.trigger())) return submit();
      setFormError(null);
      if (latest.current.onUnchanged) latest.current.onUnchanged();
      else toast?.show({ message: NO_CHANGES_MESSAGE, type: ToastType.info });
    },
    [form, submit, toast],
  );

  // One save at a time: a change made while a save is in flight is saved when it lands.
  const autosave = useCallback(async () => {
    if (auto.current.busy) return;
    auto.current.busy = true;
    try {
      while (auto.current.changed) {
        // Cleared here too: an invalid form never reaches the submit handler.
        auto.current.changed = false;
        await submit();
      }
    } finally {
      auto.current.busy = false;
    }
  }, [submit]);

  useEffect(
    () =>
      form.subscribe({
        formState: { values: true },
        callback: ({ name }) => {
          // Without a name, or while the form follows its record, the change is not the user's.
          if (!name || following.current) return;
          setStatus((current) => (current === "saving" ? current : "idle"));
          if (invalidError.current) {
            invalidError.current = false;
            setFormError(null);
          }
          if (!autosaveDelay) return;
          auto.current.changed = true;
          clearTimeout(auto.current.timer);
          auto.current.timer = setTimeout(autosave, autosaveDelay);
        },
      }),
    [form, autosave, autosaveDelay],
  );

  useEffect(
    () => () => {
      clearTimeout(savedTimer.current);
      clearTimeout(auto.current.timer);
    },
    [],
  );

  const reset = useCallback(
    (next?: TIn, { keepErrors = false }: { keepErrors?: boolean } = {}) => {
      if (!keepErrors) setFormError(null);
      setStatus("idle");
      clearTimeout(auto.current.timer);
      auto.current.changed = false;
      resetQuietly(next, false, keepErrors);
    },
    [resetQuietly],
  );

  const setValue = useCallback(
    <N extends FieldName<TIn>>(name: N, value: FieldValue<TIn, N>) =>
      // After a submit attempt a changed field is validated again, like one the user types in.
      form.setValue(name, value, { shouldDirty: true, shouldTouch: true, shouldValidate: submitted.current }),
    [form],
  );

  const clearError = useCallback((name: FieldName<TIn>) => form.clearErrors(name), [form]);
  const setError = useCallback(
    (name: FieldName<TIn>, message: string) => form.setError(name, { type: "manual", message }),
    [form],
  );

  const kit = useMemo(
    () => ({
      control: form.control,
      onScreen,
      element,
      save: async () => {
        saved.current = false;
        await submit();
        return saved.current;
      },
      saveFromButton,
      allowUnchanged,
      autosave: autosaveDelay > 0,
      leaveGuard,
    }),
    [form, onScreen, autosaveDelay, submit, saveFromButton, leaveGuard],
  );

  return useMemo(
    () => ({
      submit,
      reset,
      getValues: form.getValues,
      setValue,
      setError,
      clearError,
      isDirty,
      isSubmitting,
      status,
      formError,
      _kit: kit,
    }),
    [submit, reset, form.getValues, setValue, setError, clearError, isDirty, isSubmitting, status, formError, kit],
  );
}

/** The current value of one field, for showing or hiding other fields. Re-renders only when that value changes. */
export function useFormValue<TIn extends FormValues, TOut, N extends FieldName<TIn>>(
  form: AppForm<TIn, TOut>,
  name: N,
): FieldValue<TIn, N> {
  return useWatch({ control: form._kit.control, name });
}

/**
 * Every value of the form, for a form whose fields depend on several others (a field shown, required or disabled
 * by a rule over the whole form). Re-renders on every change: reach for `useFormValue` when one field is enough.
 */
export function useFormValues<TIn extends FormValues, TOut>(form: AppForm<TIn, TOut>): TIn {
  return useWatch({ control: form._kit.control }) as TIn;
}

/** A list field whose items are objects (headers, origins, recipients). */
export type RowsName<TIn extends FormValues> = FieldArrayPath<TIn>;

/**
 * The rows of a list field, with add and remove. Bind each row's fields by path:
 * `<FormInput form={form} name={`headers.${row.index}.key`} />`. Use `row.id` as the React key.
 */
export function useFormRows<TIn extends FormValues, TOut, N extends RowsName<TIn>>(form: AppForm<TIn, TOut>, name: N) {
  const { fields, append, remove } = useFieldArray({ control: form._kit.control, name });
  const rows = useMemo(() => fields.map((field, index) => ({ id: field.id, index })), [fields]);
  const add = useCallback((value: FieldArray<TIn, N>) => append(value), [append]);
  return { rows, add, remove: remove as (index: number) => void };
}
