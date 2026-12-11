import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendMailMock = vi.fn().mockResolvedValue({ messageId: "x" });
const createTransportMock = vi.fn(() => ({ sendMail: sendMailMock }));
vi.mock("nodemailer", () => ({ default: { createTransport: createTransportMock } }));

const BASE = {
  DATABASE_URL: "postgresql://atlas:x@localhost:5432/atlas",
  AUTH_SECRET: "a".repeat(40),
  APP_URL: "https://atlas.example.com",
};

async function load(overrides: Record<string, string | undefined>) {
  vi.resetModules();
  for (const key of Object.keys(process.env)) {
    if (/^(SMTP_|MAIL_)/.test(key)) delete process.env[key];
  }
  Object.assign(process.env, BASE, overrides);
  for (const [k, v] of Object.entries(overrides)) if (v === undefined) delete process.env[k];
  const envModule = await import("@/server/env");
  envModule.resetEnvCache();
  return { envModule, mailer: await import("@/server/mail/mailer") };
}

const saved = { ...process.env };
beforeEach(() => {
  sendMailMock.mockClear();
  createTransportMock.mockClear();
  delete (globalThis as { atlasSmtp?: unknown }).atlasSmtp;
});
afterEach(() => {
  process.env = { ...saved };
});

describe("env: mail transport", () => {
  it("refuses outbox in production", async () => {
    const { envModule } = await load({ NODE_ENV: "production", MAIL_TRANSPORT: "outbox" });
    expect(() => envModule.env()).toThrow(/outbox mail transport is dev-only/);
  });

  it("requires SMTP_HOST and MAIL_FROM for smtp", async () => {
    const { envModule } = await load({ NODE_ENV: "production", MAIL_TRANSPORT: "smtp" });
    expect(() => envModule.env()).toThrow(/SMTP_HOST is required/);
    expect(() => envModule.env()).toThrow(/MAIL_FROM is required/);
  });

  it("requires SMTP_USER and SMTP_PASSWORD together", async () => {
    const { envModule } = await load({
      NODE_ENV: "production",
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.example.com",
      MAIL_FROM: "Atlas <no-reply@example.com>",
      SMTP_USER: "user",
    });
    expect(() => envModule.env()).toThrow(/must be set together/);
  });

  it("accepts a complete smtp configuration in production, defaulting to port 587", async () => {
    const { envModule } = await load({
      NODE_ENV: "production",
      MAIL_TRANSPORT: "smtp",
      SMTP_HOST: "smtp.example.com",
      MAIL_FROM: "Atlas <no-reply@example.com>",
      SMTP_USER: "user",
      SMTP_PASSWORD: "pw",
      SMTP_PORT: "",
    });
    expect(envModule.env().SMTP_PORT).toBe(587);
  });
});

describe("smtp transport", () => {
  const smtp = {
    NODE_ENV: "production",
    MAIL_TRANSPORT: "smtp",
    SMTP_HOST: "email-smtp.eu-central-1.amazonaws.com",
    MAIL_FROM: "Atlas <no-reply@example.com>",
    SMTP_USER: "AKIAEXAMPLE",
    SMTP_PASSWORD: "secret-value",
  };

  it("requires STARTTLS on 587 and sends with MAIL_FROM", async () => {
    const { mailer } = await load({ ...smtp, SMTP_PORT: "587" });
    await mailer.sendMail({ to: "a@b.co", subject: "Hi", text: "Body" });
    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: smtp.SMTP_HOST,
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: "AKIAEXAMPLE", pass: "secret-value" },
      }),
    );
    expect(sendMailMock).toHaveBeenCalledWith({
      from: smtp.MAIL_FROM,
      to: "a@b.co",
      subject: "Hi",
      text: "Body",
    });
  });

  it("uses implicit TLS on 465 and reuses the transport", async () => {
    const { mailer } = await load({ ...smtp, SMTP_PORT: "465" });
    await mailer.sendMail({ to: "a@b.co", subject: "1", text: "x" });
    await mailer.sendMail({ to: "c@d.co", subject: "2", text: "y" });
    expect(createTransportMock).toHaveBeenCalledTimes(1);
    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({ port: 465, secure: true, requireTLS: false }),
    );
    expect(sendMailMock).toHaveBeenCalledTimes(2);
  });

  it("propagates provider failures to the caller", async () => {
    sendMailMock.mockRejectedValueOnce(new Error("550 rejected"));
    const { mailer } = await load({ ...smtp });
    await expect(mailer.sendMail({ to: "a@b.co", subject: "x", text: "y" })).rejects.toThrow("550 rejected");
  });
});
