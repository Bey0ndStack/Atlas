"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Field, Input } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/form-state";
import {
  forgotPasswordAction,
  loginAction,
  registerAction,
  resetPasswordAction,
  verifyEmailAction,
} from "./actions";

function FormMessage({ ok, message }: { ok?: boolean; message?: string }) {
  if (!message) return null;
  return <Alert tone={ok ? "success" : "danger"}>{message}</Alert>;
}

const err = (fe: Record<string, string[]> | undefined, k: string) => fe?.[k];
const aria = (fe: Record<string, string[]> | undefined, k: string) =>
  fe?.[k]?.length ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {};

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(loginAction, initialFormState);
  const fe = state.fieldErrors;
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage {...state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <Field name="email" label="Email" errors={err(fe, "email")}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email}
          {...aria(fe, "email")}
        />
      </Field>
      <Field name="password" label="Password" errors={err(fe, "password")}>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          {...aria(fe, "password")}
        />
      </Field>
      <div className="flex justify-end text-sm">
        <Link href="/forgot-password" className="text-fg-2 hover:text-fg">
          Forgot password?
        </Link>
      </div>
      <SubmitButton variant="primary" className="w-full" pendingLabel="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}

export function RegisterForm() {
  const [state, action] = useActionState(registerAction, initialFormState);
  const fe = state.fieldErrors;
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage {...state} />
      <Field name="name" label="Name" errors={err(fe, "name")}>
        <Input
          id="name"
          name="name"
          autoComplete="name"
          required
          defaultValue={state.values?.name}
          {...aria(fe, "name")}
        />
      </Field>
      <Field name="email" label="Work email" errors={err(fe, "email")}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email}
          {...aria(fe, "email")}
        />
      </Field>
      <Field
        name="password"
        label="Password"
        errors={err(fe, "password")}
        hint="At least 10 characters, with a letter and a number."
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          {...aria(fe, "password")}
        />
      </Field>
      <SubmitButton variant="primary" className="w-full" pendingLabel="Creating account…">
        Create account
      </SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(forgotPasswordAction, initialFormState);
  const fe = state.fieldErrors;
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage {...state} />
      <Field name="email" label="Email" errors={err(fe, "email")}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email}
          {...aria(fe, "email")}
        />
      </Field>
      <SubmitButton variant="primary" className="w-full" pendingLabel="Sending…">
        Send reset link
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, initialFormState);
  const fe = state.fieldErrors;
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage {...state} />
      <input type="hidden" name="token" value={token} />
      <Field
        name="password"
        label="New password"
        errors={err(fe, "password")}
        hint="At least 10 characters, with a letter and a number."
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          {...aria(fe, "password")}
        />
      </Field>
      <SubmitButton variant="primary" className="w-full" pendingLabel="Saving…">
        Set new password
      </SubmitButton>
    </form>
  );
}

export function VerifyEmailForm({ token }: { token: string }) {
  const [state, action] = useActionState(verifyEmailAction, initialFormState);
  if (state.ok) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Email verified">
          You can now create projects.
        </Alert>
        <Link href="/app" className="text-fg block text-center text-[13px] font-medium hover:underline">
          Continue to Atlas →
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <FormMessage {...state} />
      <input type="hidden" name="token" value={token} />
      <SubmitButton variant="primary" className="w-full" pendingLabel="Verifying…">
        Confirm email address
      </SubmitButton>
    </form>
  );
}
