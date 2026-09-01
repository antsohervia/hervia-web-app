function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  supabaseUrl: required(
    "NEXT_PUBLIC_SUPABASE_URL",
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  ),
  supabaseAnonKey: required(
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ),
  appDomain: process.env.NEXT_PUBLIC_APP_DOMAIN ?? "trackapp.com",
  devHost: process.env.NEXT_PUBLIC_DEV_HOST ?? "localhost:3000",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "support@trackapp.com",
};

export type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  secure: boolean;
};

export function getSmtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM;
  if (!host || !user || !pass || !from) return null;
  return {
    host,
    port: Number(process.env.SMTP_PORT ?? "587"),
    user,
    pass,
    from,
    secure: process.env.SMTP_SECURE === "true",
  };
}

export function getUnsubscribeSecret(): string {
  return required(
    "EMAIL_UNSUBSCRIBE_SECRET",
    process.env.EMAIL_UNSUBSCRIBE_SECRET,
  );
}

/**
 * Secret du Send Email Hook Supabase (format `v1,whsec_<base64>`).
 * Sert à valider la signature Standard Webhooks des requêtes entrantes.
 */
export type OrangeSmsConfig = {
  clientId: string;
  clientSecret: string;
  /** MSISDN de l'expéditeur, sans `+` ni préfixe `tel:` (ex. 261340000000). */
  senderMsisdn: string;
  senderName: string | null;
  baseUrl: string;
};

/**
 * Config de l'API Orange SMS A2P. Même sémantique que `getSmtpConfig()` :
 * retourne `null` si une variable manque, jamais de throw — les call sites
 * traitent l'absence de config comme « canal indisponible ».
 */
export function getOrangeSmsConfig(): OrangeSmsConfig | null {
  const clientId = process.env.ORANGE_SMS_CLIENT_ID;
  const clientSecret = process.env.ORANGE_SMS_CLIENT_SECRET;
  const senderMsisdn = process.env.ORANGE_SMS_SENDER_MSISDN;
  if (!clientId || !clientSecret || !senderMsisdn) return null;
  return {
    clientId,
    clientSecret,
    // Tolère une saisie `+261…` ou `tel:+261…` dans l'env.
    senderMsisdn: senderMsisdn.replace(/^tel:/, "").replace(/^\+/, "").trim(),
    senderName: process.env.ORANGE_SMS_SENDER_NAME || null,
    baseUrl: (
      process.env.ORANGE_SMS_BASE_URL ?? "https://api.orange.com"
    ).replace(/\/+$/, ""),
  };
}

/**
 * Secret du Send SMS Hook Supabase (format `v1,whsec_<base64>`).
 * Sert à valider la signature Standard Webhooks des requêtes entrantes.
 */
export function getAuthSmsHookSecret(): string {
  return required("AUTH_SMS_HOOK_SECRET", process.env.AUTH_SMS_HOOK_SECRET);
}

export function getAuthEmailHookSecret(): string {
  return required(
    "AUTH_EMAIL_HOOK_SECRET",
    process.env.AUTH_EMAIL_HOOK_SECRET,
  );
}

export function getServiceRoleKey(): string {
  return required(
    "SUPABASE_SERVICE_ROLE_KEY",
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}
