"use server";

import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/safe-redirect";
import { formValues, toFormState, type FormState } from "@/server/actions/form-state";
import { clientKey, endSession, requireUser, startSession } from "@/server/auth/current";
import {
  authenticate,
  registerUser,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  verifyEmail,
} from "@/server/auth/service";
import { rateLimit } from "@/server/rate-limit";

const MIN = 60_000;

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["name", "email"]);
  try {
    rateLimit(`register:${await clientKey()}`, 5, 15 * MIN);
    const { userId } = await registerUser({ ...values, password: formData.get("password") });
    await startSession(userId);
  } catch (err) {
    return toFormState(err, values);
  }
  redirect("/app?welcome=1");
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["email"]);
  try {
    const ip = await clientKey();
    rateLimit(`login:ip:${ip}`, 20, 15 * MIN);
    rateLimit(`login:email:${values.email?.trim().toLowerCase()}`, 8, 15 * MIN);
    const { userId } = await authenticate({ email: values.email, password: formData.get("password") });
    await startSession(userId);
  } catch (err) {
    return toFormState(err, values);
  }
  redirect(safeNextPath(formData.get("next")));
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

export async function forgotPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["email"]);
  try {
    rateLimit(`reset-request:${await clientKey()}`, 5, 15 * MIN);
    await requestPasswordReset(values);
  } catch (err) {
    return toFormState(err, values);
  }
  return {
    ok: true,
    message: "If an account exists for that email, a reset link is on its way. It expires in 1 hour.",
  };
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    rateLimit(`reset:${await clientKey()}`, 10, 15 * MIN);
    await resetPassword({ token: formData.get("token"), password: formData.get("password") });
  } catch (err) {
    return toFormState(err);
  }
  redirect("/login?reset=1");
}

export async function verifyEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    rateLimit(`verify:${await clientKey()}`, 20, 15 * MIN);
    await verifyEmail(String(formData.get("token") ?? ""));
  } catch (err) {
    return toFormState(err);
  }
  return { ok: true, message: "Email verified. You can now create projects." };
}

export async function resendVerificationAction(_prev: FormState): Promise<FormState> {
  try {
    const user = await requireUser();
    rateLimit(`resend:${user.id}`, 3, 15 * MIN);
    const { alreadyVerified } = await resendVerification(user.id);
    return {
      ok: true,
      message: alreadyVerified ? "Your email is already verified." : "Verification email sent.",
    };
  } catch (err) {
    return toFormState(err);
  }
}
