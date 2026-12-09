import { createTransport } from "nodemailer";
import { z } from "zod";

export type AuthEmail = {
  to: string;
  purpose: "EMAIL_VERIFICATION" | "PASSWORD_RESET";
  token: string;
  setPassword?: boolean;
};

export type SendAuthEmail = (message: AuthEmail) => Promise<void>;

const settings = z.object({
  AUTH_FRONTEND_URL: z.url().refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      && !url.search && !url.hash && url.pathname === "/";
  }).optional(),
  SMTP_HOST: z.string().trim().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.enum(["true", "false"]).default("false"),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  SMTP_FROM: z.email().optional(),
});

export function createEmailSender(values: NodeJS.ProcessEnv, production: boolean): SendAuthEmail {
  const result = settings.safeParse(values);
  if (!result.success) {
    throw new Error(`Missing or invalid configuration: ${result.error.issues.map(({ path }) => path.join(".")).join(", ")}`);
  }
  const config = result.data;
  if (!production && !config.SMTP_HOST && !config.SMTP_FROM && !config.SMTP_USER && !config.SMTP_PASSWORD) {
    return async () => { throw new Error("Email transport is not configured"); };
  }
  if (!config.SMTP_HOST || !config.SMTP_FROM || !config.AUTH_FRONTEND_URL
      || Boolean(config.SMTP_USER) !== Boolean(config.SMTP_PASSWORD)
      || (production && !config.AUTH_FRONTEND_URL.startsWith("https://"))) {
    throw new Error("Missing or invalid configuration: SMTP_HOST, SMTP_FROM, SMTP_USER, SMTP_PASSWORD, AUTH_FRONTEND_URL");
  }

  const transport = createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE === "true",
    requireTLS: production,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10_000,
    auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD! } : undefined,
  });

  return async ({ to, purpose, token, setPassword }) => {
    const verify = purpose === "EMAIL_VERIFICATION";
    const url = new URL(verify ? "/verify-email" : "/reset-password", config.AUTH_FRONTEND_URL);
    const instruction = setPassword ? "verify your email and set your password" : verify ? "verify your email" : "reset your password";
    // The browser fragment keeps the token out of HTTP requests to the frontend host.
    url.hash = new URLSearchParams(setPassword ? { token, mode: "set-password" } : { token }).toString();
    await transport.sendMail({
      from: config.SMTP_FROM,
      to,
      subject: verify ? "Verify your EpaDash email" : "Reset your EpaDash password",
      text: `Open this link to ${instruction}:\n\n${url.href}\n\nIf you did not request this, you can ignore this message.`,
    });
  };
}
