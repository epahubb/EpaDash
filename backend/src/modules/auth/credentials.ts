import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const keyLength = 64;
const hashPattern = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/;
const dummyHash = `scrypt-v1:${"0".repeat(32)}:${"0".repeat(128)}`;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, scryptOptions, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const digest = await deriveKey(password, salt);
  return `scrypt-v1:${salt.toString("hex")}:${digest.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash?: string) {
  const stored = hashPattern.exec(storedHash ?? "");
  const [, salt, digest] = stored ?? hashPattern.exec(dummyHash)!;
  const candidate = await deriveKey(password, Buffer.from(salt, "hex"));
  const matches = timingSafeEqual(candidate, Buffer.from(digest, "hex"));
  return Boolean(stored) && matches;
}

export const createToken = () => randomBytes(32).toString("base64url");
export const digestToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
