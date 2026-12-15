import { randomBytes, randomUUID } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";

const issuer = "epadash-auth";
const audience = "epadash-api";
const type = "at+jwt";

export function readAccessTokenKey(values: NodeJS.ProcessEnv, production: boolean) {
  const secret = values.AUTH_ACCESS_TOKEN_SECRET;
  if (secret === undefined && !production) return randomBytes(32);
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error("Missing or invalid configuration: AUTH_ACCESS_TOKEN_SECRET");
  }
  return Buffer.from(secret, "hex");
}

export function createAccessTokens(key: Uint8Array) {
  return {
    issue(accountId: string, sessionId: string, issuedAt: number, expiresAt: number) {
      return new SignJWT({ sid: sessionId })
        .setProtectedHeader({ alg: "HS256", typ: type })
        .setSubject(accountId)
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt(issuedAt)
        .setExpirationTime(expiresAt)
        .setJti(randomUUID())
        .sign(key);
    },
    async verify(token: string) {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: ["HS256"], issuer, audience, typ: type,
          requiredClaims: ["sub", "sid", "iat", "exp"],
        });
        if (typeof payload.sid === "string" && typeof payload.sub === "string") {
          return { sessionId: payload.sid, accountId: payload.sub };
        }
      } catch {
        return undefined;
      }
    },
  };
}
