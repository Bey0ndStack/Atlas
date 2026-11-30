"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formValues, toFormState, type FormState } from "@/server/actions/form-state";
import { actorFrom, requireUser, startSession } from "@/server/auth/current";
import { changePassword, updateProfile } from "@/server/auth/service";
import { archiveProject, createProject, restoreProject, updateProject } from "@/server/projects/service";
import { rateLimit } from "@/server/rate-limit";

export async function createProjectAction(
  orgSlug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ["name", "description"]);
  let slug: string;
  try {
    const user = await requireUser();
    rateLimit(`project:create:${user.id}`, 20, 60_000);
    slug = (await createProject(actorFrom(user), orgSlug, values)).slug;
  } catch (err) {
    return toFormState(err, values);
  }
  revalidatePath(`/w/${orgSlug}`, "layout");
  redirect(`/w/${orgSlug}/projects/${slug}`);
}

export async function updateProjectAction(
  orgSlug: string,
  projectId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ["name", "description"]);
  try {
    const user = await requireUser();
    await updateProject(actorFrom(user), orgSlug, projectId, values);
  } catch (err) {
    return toFormState(err, values);
  }
  revalidatePath(`/w/${orgSlug}`, "layout");
  return { ok: true, message: "Project details saved.", values };
}

export async function setProjectArchivedAction(
  orgSlug: string,
  projectId: string,
  archived: boolean,
  _prev: FormState,
): Promise<FormState> {
  try {
    const user = await requireUser();
    const fn = archived ? archiveProject : restoreProject;
    await fn(actorFrom(user), orgSlug, projectId);
  } catch (err) {
    return toFormState(err);
  }
  revalidatePath(`/w/${orgSlug}`, "layout");
  return { ok: true, message: archived ? "Project archived." : "Project restored." };
}

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["name"]);
  try {
    const user = await requireUser();
    await updateProfile(user.id, values.name);
  } catch (err) {
    return toFormState(err, values);
  }
  revalidatePath("/w", "layout");
  return { ok: true, message: "Profile saved.", values };
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await requireUser();
    rateLimit(`password:change:${user.id}`, 5, 15 * 60_000);
    await changePassword(
      user.id,
      String(formData.get("currentPassword") ?? ""),
      String(formData.get("newPassword") ?? ""),
    );
    // All sessions were revoked; issue a fresh one for this browser.
    await startSession(user.id);
  } catch (err) {
    return toFormState(err);
  }
  return { ok: true, message: "Password changed. Other sessions were signed out." };
}
