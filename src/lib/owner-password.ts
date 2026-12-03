import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const keyLength = 32;
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, scryptOptions, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export function parseOwnerPasswordHash(value: string) {
  const match = /^scrypt:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(value);
  if (!match) return null;
  return { salt: Buffer.from(match[1], "hex"), key: Buffer.from(match[2], "hex") };
}

export async function hashOwnerPassword(password: string) {
  if ([...password].length < 8 || Buffer.byteLength(password, "utf8") > 128) {
    throw new Error("Use at least 8 characters and at most 128 UTF-8 bytes.");
  }
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt:${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyOwnerPassword(password: string, hash: NonNullable<ReturnType<typeof parseOwnerPasswordHash>>) {
  if (Buffer.byteLength(password, "utf8") > 128) return false;
  const candidate = await derive(password, hash.salt);
  return timingSafeEqual(candidate, hash.key);
}
