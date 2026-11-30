"use client";

import { useActionState } from "react";
import { changePasswordAction, updateProfileAction } from "@/app/w/[org]/actions";
import { Alert, Field, Input } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/form-state";

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [state, action] = useActionState(updateProfileAction, initialFormState);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message ? <Alert tone={state.ok ? "success" : "danger"}>{state.message}</Alert> : null}
      <Field name="name" label="Name" errors={state.fieldErrors?.name}>
        <Input id="name" name="name" required maxLength={80} defaultValue={state.values?.name ?? name} />
      </Field>
      <Field name="email" label="Email" hint="Changing your email is not supported yet.">
        <Input id="email" value={email} disabled readOnly />
      </Field>
      <SubmitButton variant="secondary" pendingLabel="Saving…">
        Save profile
      </SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePasswordAction, initialFormState);
  return (
    <form action={action} className="space-y-4" noValidate key={state.ok ? "done" : "form"}>
      {state.message ? <Alert tone={state.ok ? "success" : "danger"}>{state.message}</Alert> : null}
      <Field name="currentPassword" label="Current password" errors={state.fieldErrors?.currentPassword}>
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <Field
        name="newPassword"
        label="New password"
        errors={state.fieldErrors?.newPassword}
        hint="At least 10 characters, with a letter and a number."
      >
        <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" required />
      </Field>
      <SubmitButton variant="secondary" pendingLabel="Updating…">
        Change password
      </SubmitButton>
    </form>
  );
}
