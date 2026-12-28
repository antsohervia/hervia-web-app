import "server-only";
import { getSentConfig } from "@/lib/env";
import type { ChannelSendResult } from "@/lib/notifications/types";

/**
 * Client minimal de l'API Sent v3 (https://docs.sent.dm), utilisé pour
 * acheminer les codes OTP par WhatsApp puis SMS.
 *
 * `fetch` nu plutôt que le SDK : deux appels suffisent, et le SDK retente par
 * défaut — à proscrire ici puisque chaque envoi est facturé.
 */

const SENT_BASE_URL = "https://api.sent.dm";

export type SentChannel = "whatsapp" | "sms";

export type SentMessageStatus =
  | "QUEUED"
  | "ROUTED"
  | "SENT"
  | "DELIVERED"
  | "READ"
  | "FAILED"
  | "SCHEDULED"
  | "CANCELLED"
  | "FILTERED"
  | "BLOCKED";

type SentErrorBody = {
  error?: { code?: string; message?: string } | null;
};

/** Résume une réponse d'erreur Sent pour les logs, sans le corps complet. */
async function describeError(res: Response): Promise<string> {
  const json = (await res.json().catch(() => null)) as SentErrorBody | null;
  const code = json?.error?.code ?? "UNKNOWN";
  const message = json?.error?.message ?? "";
  return `Sent ${res.status} ${code}${message ? `: ${message}` : ""}`;
}

/**
 * Envoie le code OTP via le template d'authentification configuré, sur un
 * canal imposé. Un canal imposé ne bascule jamais tout seul : la cascade
 * WhatsApp → SMS est pilotée par `lib/auth/otp-delivery.ts`.
 *
 * `to` doit être un numéro E.164 (`+261340000000`).
 */
export async function sendOtpMessage(args: {
  to: string;
  channel: SentChannel;
  code: string;
  idempotencyKey?: string;
}): Promise<ChannelSendResult> {
  const cfg = getSentConfig();
  if (!cfg) {
    return { ok: false, error: "Sent non configuré", retryable: true };
  }
  if (!args.to.startsWith("+")) {
    return {
      ok: false,
      error: "Numéro non normalisé (E.164 attendu)",
      retryable: false,
    };
  }

  let res: Response;
  try {
    res = await fetch(`${SENT_BASE_URL}/v3/messages`, {
      method: "POST",
      headers: {
        "x-api-key": cfg.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(args.idempotencyKey
          ? { "Idempotency-Key": args.idempotencyKey }
          : {}),
      },
      body: JSON.stringify({
        to: [args.to],
        channel: [args.channel],
        template: {
          name: cfg.otpTemplate,
          parameters: { [cfg.otpTemplateVariable]: args.code },
        },
      }),
      cache: "no-store",
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      retryable: true,
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      error: await describeError(res),
      retryable: res.status >= 500 || res.status === 429,
    };
  }

  const json = (await res.json().catch(() => null)) as {
    data?: { recipients?: { message_id?: string }[] };
  } | null;

  return {
    ok: true,
    providerMessageId: json?.data?.recipients?.[0]?.message_id ?? null,
  };
}

/**
 * Statut courant d'un message. Retourne `null` si la lecture échoue : l'appelant
 * traite ce cas comme « pas encore de verdict » et réessaie.
 */
export async function getMessageStatus(
  messageId: string,
): Promise<{ status: SentMessageStatus; reasonCode: string | null } | null> {
  const cfg = getSentConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(
      `${SENT_BASE_URL}/v3/messages/${encodeURIComponent(messageId)}`,
      {
        headers: { "x-api-key": cfg.apiKey, Accept: "application/json" },
        cache: "no-store",
      },
    );
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as {
      data?: { status?: SentMessageStatus; reason_code?: string | null };
    } | null;
    if (!json?.data?.status) return null;
    return {
      status: json.data.status,
      reasonCode: json.data.reason_code ?? null,
    };
  } catch {
    return null;
  }
}
