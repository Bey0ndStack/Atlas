"use client";

import { useActionState } from "react";
import { resendVerificationAction } from "@/app/(auth)/actions";
import { Alert } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/form-state";

export function VerifyEmailBanner({ email, devMailbox }: { email: string; devMailbox: boolean }) {
  const [state, action] = useActionState(resendVerificationAction, initialFormState);
  return (
    <Alert
      tone="warning"
      title="Verify your email to create projects"
      action={
        <form action={action}>
          <SubmitButton size="sm" pendingLabel="Sending…">
            Resend email
          </SubmitButton>
        </form>
      }
    >
      {state.message ?? (
        <>
          We sent a link to <span className="text-fg">{email}</span>.
          {devMailbox ? (
            <>
              {" "}
              Local development: open the{" "}
              <a href="/dev/mailbox" className="text-fg underline underline-offset-2">
                dev mailbox
              </a>
              .
            </>
          ) : null}
        </>
      )}
    </Alert>
  );
}
