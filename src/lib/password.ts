const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Readable random temporary password (no look-alike characters). Uses Web Crypto; client or server. */
export function generatePassword(length = 12): string {
  const bytes = new Uint32Array(Math.max(10, length));
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => ALPHABET[n % ALPHABET.length]).join("");
}
