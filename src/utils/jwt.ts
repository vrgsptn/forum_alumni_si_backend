import crypto from "node:crypto";
import { env } from "../config/env";

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  fid: string;
  jti: string;
  iat: number;
  exp: number;
}

export type VerifyAccessTokenResult =
  | { status: "valid"; payload: AccessTokenPayload }
  | { status: "expired"; payload: AccessTokenPayload }
  | { status: "invalid" };

const JWT_HEADER_B64 = Buffer.from(
  JSON.stringify({ alg: "HS256", typ: "JWT" })
).toString("base64url");

function signInput(data: string): Buffer {
  return crypto
    .createHmac("sha256", env.JWT_ACCESS_SECRET)
    .update(data)
    .digest();
}

export function signAccessToken(
  claims: { sub: string; sid: string; fid: string },
  ttlSeconds: number
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: AccessTokenPayload = {
    sub: claims.sub,
    sid: claims.sid,
    fid: claims.fid,
    jti: crypto.randomUUID(),
    iat: nowSec,
    exp: nowSec + Math.max(1, Math.floor(ttlSeconds)),
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${JWT_HEADER_B64}.${payloadB64}`;
  const signatureB64 = signInput(signingInput).toString("base64url");
  return `${signingInput}.${signatureB64}`;
}

export function verifyAccessToken(
  token: string,
  options?: { ignoreExpiration?: boolean }
): VerifyAccessTokenResult {
  if (!token || typeof token !== "string") {
    return { status: "invalid" };
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    return { status: "invalid" };
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) {
    return { status: "invalid" };
  }

  try {
    const header = JSON.parse(
      Buffer.from(headerB64, "base64url").toString("utf8")
    ) as { alg?: string; typ?: string };
    if (header.alg !== "HS256" || header.typ !== "JWT") {
      return { status: "invalid" };
    }

    const expectedSig = signInput(`${headerB64}.${payloadB64}`);
    const actualSig = Buffer.from(signatureB64, "base64url");
    if (
      expectedSig.length !== actualSig.length ||
      !crypto.timingSafeEqual(expectedSig, actualSig)
    ) {
      return { status: "invalid" };
    }

    const payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as Partial<AccessTokenPayload>;

    if (
      typeof payload.sub !== "string" ||
      typeof payload.sid !== "string" ||
      typeof payload.fid !== "string" ||
      typeof payload.jti !== "string" ||
      typeof payload.iat !== "number" ||
      typeof payload.exp !== "number"
    ) {
      return { status: "invalid" };
    }

    const normalized = payload as AccessTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!options?.ignoreExpiration && normalized.exp <= nowSec) {
      return { status: "expired", payload: normalized };
    }

    return { status: "valid", payload: normalized };
  } catch {
    return { status: "invalid" };
  }
}
