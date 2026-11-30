"use client";

import { useActionState } from "react";
import { createProjectAction, setProjectArchivedAction, updateProjectAction } from "@/app/w/[org]/actions";
import { Alert, Field, Input, Textarea } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/form-state";

export function CreateProjectForm({ orgSlug, disabledReason }: { orgSlug: string; disabledReason?: string }) {
  const [state, action] = useActionState(createProjectAction.bind(null, orgSlug), initialFormState);
  const fe = state.fieldErrors;
  return (
    <form action={action} className="space-y-5" noValidate>
      {state.message ? <Alert tone="danger">{state.message}</Alert> : null}
      {disabledReason ? <Alert tone="warning">{disabledReason}</Alert> : null}
      <Field
        name="name"
        label="Project name"
        errors={fe?.name}
        hint="For example: “Storefront platform” or “Payments API”."
      >
        <Input
          id="name"
          name="name"
          required
          maxLength={80}
          defaultValue={state.values?.name}
          aria-invalid={!!fe?.name}
        />
      </Field>
      <Field
        name="description"
        label="Short description"
        errors={fe?.description}
        hint="Optional. What is this system for? You'll give detailed requirements to the AI Architecture Engineer later."
      >
        <Textarea
          id="description"
          name="description"
          maxLength={2000}
          defaultValue={state.values?.description}
          aria-invalid={!!fe?.description}
        />
      </Field>
      <div className="border-border bg-muted rounded-md border px-4 py-3 text-sm">
        <p className="font-semibold">Cloud provider: AWS · Output: Terraform HCL</p>
        <p className="text-muted-foreground">Atlas v0.1 targets AWS and Terraform only.</p>
      </div>
      <SubmitButton pendingLabel="Creating…" disabled={!!disabledReason}>
        Create project
      </SubmitButton>
    </form>
  );
}

export function EditProjectForm({
  orgSlug,
  projectId,
  name,
  description,
  readOnly,
}: {
  orgSlug: string;
  projectId: string;
  name: string;
  description: string;
  readOnly: boolean;
}) {
  const [state, action] = useActionState(
    updateProjectAction.bind(null, orgSlug, projectId),
    initialFormState,
  );
  const fe = state.fieldErrors;
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message ? <Alert tone={state.ok ? "success" : "danger"}>{state.message}</Alert> : null}
      <Field name="name" label="Name" errors={fe?.name}>
        <Input
          id="name"
          name="name"
          required
          maxLength={80}
          defaultValue={state.values?.name ?? name}
          disabled={readOnly}
        />
      </Field>
      <Field name="description" label="Description" errors={fe?.description}>
        <Textarea
          id="description"
          name="description"
          maxLength={2000}
          defaultValue={state.values?.description ?? description}
          disabled={readOnly}
        />
      </Field>
      {readOnly ? null : (
        <SubmitButton variant="secondary" pendingLabel="Saving…">
          Save details
        </SubmitButton>
      )}
    </form>
  );
}

export function ArchiveProjectForm({
  orgSlug,
  projectId,
  archived,
}: {
  orgSlug: string;
  projectId: string;
  archived: boolean;
}) {
  const [state, action] = useActionState(
    setProjectArchivedAction.bind(null, orgSlug, projectId, !archived),
    initialFormState,
  );
  return (
    <form action={action} className="space-y-3">
      {state.message ? <Alert tone={state.ok ? "success" : "danger"}>{state.message}</Alert> : null}
      <SubmitButton
        variant={archived ? "secondary" : "danger"}
        pendingLabel={archived ? "Restoring…" : "Archiving…"}
      >
        {archived ? "Restore project" : "Archive project"}
      </SubmitButton>
    </form>
  );
}
