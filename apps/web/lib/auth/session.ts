import crypto from "node:crypto";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME } from "@/lib/auth/constants";

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;
export type UserRole = "admin" | "operador";

interface SessionPayload {
  username: string;
  role: UserRole;
  exp: number;
}

function getSessionSecret(): string {
  const value = process.env.SESSION_SECRET;
  if (!value && process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET nao configurado.");
  }
  return value ?? "servico_integracao_nuntec-dev-session-secret";
}

function shouldUseSecureCookie(): boolean {
  const override = process.env.SESSION_COOKIE_SECURE?.trim().toLowerCase();
  if (override === "false" || override === "0" || override === "no") {
    return false;
  }
  if (override === "true" || override === "1" || override === "yes") {
    return true;
  }
  return process.env.NODE_ENV === "production";
}

function signPayload(payloadB64: string): string {
  return crypto.createHmac("sha256", getSessionSecret()).update(payloadB64).digest("base64url");
}

function encodePayload(payload: SessionPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodePayload(payloadB64: string): SessionPayload | null {
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    if (typeof parsed.username !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    const role = parsed.role === "admin" ? "admin" : "operador";
    return { username: parsed.username, exp: parsed.exp, role };
  } catch {
    return null;
  }
}

export function createSessionToken(username: string, role: UserRole): string {
  const payload: SessionPayload = {
    username,
    role,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const payloadB64 = encodePayload(payload);
  const signature = signPayload(payloadB64);
  return `${payloadB64}.${signature}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) {
    return null;
  }

  const [payloadB64, signature] = token.split(".");
  if (!payloadB64 || !signature) {
    return null;
  }

  const expected = signPayload(payloadB64);
  const provided = Buffer.from(signature);
  const generated = Buffer.from(expected);
  if (provided.length !== generated.length) {
    return null;
  }

  if (!crypto.timingSafeEqual(provided, generated)) {
    return null;
  }

  const payload = decodePayload(payloadB64);
  if (!payload) {
    return null;
  }

  if (payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }

  return payload;
}

export async function setSessionCookie(username: string, role: UserRole): Promise<void> {
  const store = await cookies();
  store.set(AUTH_COOKIE_NAME, createSessionToken(username, role), {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(AUTH_COOKIE_NAME);
}

export async function getSessionFromCookie(): Promise<SessionPayload | null> {
  const store = await cookies();
  return verifySessionToken(store.get(AUTH_COOKIE_NAME)?.value);
}
