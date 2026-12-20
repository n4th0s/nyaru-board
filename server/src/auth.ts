import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "./config.ts";
import { verifyPassword } from "./password.ts";

type TokenPayload = { u: string; exp: number };

function sign(data: string): string {
  return createHmac("sha256", config.sessionSecret).update(data).digest("base64url");
}

export function issueToken(user: string): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + config.sessionDays * 24 * 60 * 60 * 1000;
  const body = Buffer.from(JSON.stringify({ u: user, exp: expiresAt } satisfies TokenPayload)).toString("base64url");
  return { token: `${body}.${sign(body)}`, expiresAt };
}

export function verifyToken(token: string | undefined | null): TokenPayload | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as TokenPayload;
    if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function checkCredentials(user: string, password: string): boolean {
  // ユーザ名が違っても同じ時間がかかるよう、常にパスワード検証を行う
  const passwordOk = verifyPassword(password, config.adminPasswordHash);
  return passwordOk && user === config.adminUser;
}

// ログイン失敗が続いたら一時的に受け付けない（総当たり対策）
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 10;
const failures = new Map<string, { count: number; since: number }>();

export function isLockedOut(key: string): boolean {
  const entry = failures.get(key);
  if (!entry) return false;
  if (Date.now() - entry.since > WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

export function recordFailure(key: string): void {
  const entry = failures.get(key);
  if (!entry || Date.now() - entry.since > WINDOW_MS) failures.set(key, { count: 1, since: Date.now() });
  else entry.count++;
}

export function clearFailures(key: string): void {
  failures.delete(key);
}
