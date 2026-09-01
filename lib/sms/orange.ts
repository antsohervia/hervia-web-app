import "server-only";
import { getOrangeSmsConfig } from "@/lib/env";
import type { ChannelSendResult } from "@/lib/notifications/types";

/**
 * Client de l'API Orange SMS A2P (cf. `swagger-developer-dr.json`).
 *
 * Deux appels : OAuth2 client_credentials sur `/oauth/v3/token`, puis
 * `POST /smsmessaging/v1/outbound/{senderAddress}/requests` avec le Bearer.
 * Le token est mis en cache en module scope (même approche que le singleton
 * `Transporter` de `lib/email/client.ts`) car chaque SMS est facturé et le
 * token est valable plusieurs heures.
 */

/** Le swagger plafonne `outboundSMSTextMessage.message` à 160 caractères. */
export const SMS_MAX_LENGTH = 160;

/** Marge de sécurité avant expiration du token, pour éviter les 401 de bord. */
const TOKEN_EXPIRY_MARGIN_MS = 60_000;

type CachedToken = { value: string; expiresAt: number };

let cachedToken: CachedToken | null = null;

/** Vide le cache de token (appelé sur 401 avant de retenter). */
function invalidateToken(): void {
  cachedToken = null;
}

async function fetchAccessToken(): Promise<string | null> {
  const cfg = getOrangeSmsConfig();
  if (!cfg) return null;

  const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString(
    "base64",
  );

  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/oauth/v3/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: "grant_type=client_credentials",
      cache: "no-store",
    });
  } catch (err) {
    console.error("[orange-sms] token network error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }

  if (!res.ok) {
    console.error("[orange-sms] token request failed", {
      status: res.status,
      body: (await res.text().catch(() => "")).slice(0, 300),
    });
    return null;
  }

  const json = (await res.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
  } | null;

  if (!json?.access_token) return null;

  const ttlMs = Number(json.expires_in ?? 3600) * 1000;
  cachedToken = {
    value: json.access_token,
    expiresAt: Date.now() + Math.max(0, ttlMs - TOKEN_EXPIRY_MARGIN_MS),
  };
  return cachedToken.value;
}

/** Retourne un token valide, depuis le cache si possible. */
async function getAccessToken(): Promise<string | null> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }
  return fetchAccessToken();
}

/** Erreurs métier Orange qu'il est inutile de retenter. */
function isPermanentError(status: number, body: string): boolean {
  // SVC0280 = message trop long, POL000x = violation de politique.
  if (/SVC0002|SVC0003|SVC0004|SVC0280|POL000\d/.test(body)) return true;
  // 400/403/404/406 = requête invalide côté appelant.
  return status === 400 || status === 403 || status === 404 || status === 406;
}

async function postSms(
  token: string,
  to: string,
  message: string,
): Promise<Response> {
  const cfg = getOrangeSmsConfig();
  if (!cfg) throw new Error("Orange SMS non configuré");

  const sender = `tel:+${cfg.senderMsisdn}`;
  const url = `${cfg.baseUrl}/smsmessaging/v1/outbound/${encodeURIComponent(
    sender,
  )}/requests`;

  return fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      outboundSMSMessageRequest: {
        address: `tel:${to}`,
        senderAddress: sender,
        ...(cfg.senderName ? { senderName: cfg.senderName } : {}),
        outboundSMSTextMessage: { message },
      },
    }),
    cache: "no-store",
  });
}

/**
 * Envoie un SMS. `to` doit être un numéro E.164 (`+261340000000`), tel que
 * produit par `normalizePhone`.
 *
 * Réutilise le type de retour des canaux de notification pour rester
 * compatible avec l'outbox (`retryable` pilote le backoff).
 */
export async function sendSms(args: {
  to: string;
  message: string;
}): Promise<ChannelSendResult> {
  const { to } = args;

  if (!getOrangeSmsConfig()) {
    return { ok: false, error: "Orange SMS non configuré", retryable: true };
  }
  if (!to.startsWith("+")) {
    return { ok: false, error: "Numéro non normalisé (E.164 attendu)", retryable: false };
  }

  const message = args.message.slice(0, SMS_MAX_LENGTH);

  let token = await getAccessToken();
  if (!token) {
    return { ok: false, error: "Token Orange indisponible", retryable: true };
  }

  let res: Response;
  try {
    res = await postSms(token, to, message);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      retryable: true,
    };
  }

  // Token révoqué / expiré côté Orange : on le jette et on retente une fois.
  if (res.status === 401) {
    invalidateToken();
    token = await fetchAccessToken();
    if (!token) {
      return { ok: false, error: "Token Orange indisponible", retryable: true };
    }
    try {
      res = await postSms(token, to, message);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        retryable: true,
      };
    }
  }

  if (res.ok) {
    const json = (await res.json().catch(() => null)) as {
      outboundSMSMessageRequest?: { resourceURL?: string };
    } | null;
    return {
      ok: true,
      providerMessageId:
        json?.outboundSMSMessageRequest?.resourceURL ?? null,
    };
  }

  const body = (await res.text().catch(() => "")).slice(0, 500);
  return {
    ok: false,
    error: `Orange ${res.status}: ${body}`,
    retryable: !isPermanentError(res.status, body),
  };
}
