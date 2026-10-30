import { createHash, randomBytes, randomInt } from "node:crypto";

/** Unambiguous alphabet (no I, L, O, 0, 1). */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;

function pepper() {
  const p = process.env.CODE_PEPPER;
  if (!p) throw new Error("CODE_PEPPER is not set");
  return p;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** 8 random characters, no separator. */
export function generateCode(): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

/** XXXX-XXXX for display. */
export function formatCode(code: string): string {
  const c = normalizeCode(code);
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

/** Uppercase, strips dashes, spaces and any other separator. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Storage hash of an access code (accepts XXXX-XXXX or raw). */
export function hashCode(code: string): string {
  return sha256(normalizeCode(code) + pepper());
}

/** 32 random bytes, base64url, for the QR link. */
export function generateLinkToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashLinkToken(token: string): string {
  return sha256(token + pepper());
}
