import { useRef } from "react";
import { z } from "zod";
import { Form, FormInput, requiredText, useAppForm } from "@humansignal/app-common/forms";

const schema = z.object({ title: requiredText() });

type TabNameFormProps = {
  title: string;
  onSave: (title: string) => void;
  onCancel: () => void;
};

/** Renames a tab in place: Enter or leaving the field saves, Escape or an empty name keeps the old name. */
export const TabNameForm = ({ title, onSave, onCancel }: TabNameFormProps) => {
  // Enter saves and the field then loses focus: the name is saved once.
  const done = useRef(false);
  const form = useAppForm({
    schema,
    defaultValues: { title },
    onSubmit: async (values) => {
      if (done.current) return;
      done.current = true;
      onSave(values.title.trim());
    },
  });

  const cancel = () => {
    if (done.current) return;
    done.current = true;
    onCancel();
  };

  const finish = () => {
    if (!form.getValues().title.trim()) cancel();
    else void form.submit();
  };

  return (
    <Form
      form={form}
      gap="tight"
      onBlur={finish}
      onKeyDown={(event) => {
        // The tab and the tab list react to these keys too.
        if (event.key === "Enter" || event.key === "Escape" || event.key === " ") event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}
    >
      <FormInput
        form={form}
        name="title"
        size="smaller"
        autoFocus
        aria-label="Tab name"
        data-testid="dm-tab-name-input"
      />
    </Form>
  );
};
