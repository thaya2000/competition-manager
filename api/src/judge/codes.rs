//! Judge access codes and QR link tokens. Byte-for-byte compatible with src/lib/judge/codes.ts of the
//! Next.js app, so hashes already stored in "AccessCode" keep matching.
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use rand::RngExt;
use sha2::{Digest, Sha256};

/// Unambiguous alphabet (no I, L, O, 0, 1).
pub const CODE_ALPHABET: &str = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
pub const CODE_LENGTH: usize = 8;

fn sha256_hex(s: &str) -> String {
    hex::encode(Sha256::digest(s.as_bytes()))
}

/// 8 random characters, no separator.
pub fn generate_code() -> String {
    let alphabet = CODE_ALPHABET.as_bytes();
    let mut rng = rand::rng();
    (0..CODE_LENGTH).map(|_| alphabet[rng.random_range(0..alphabet.len())] as char).collect()
}

/// Uppercase, strips dashes, spaces and any other non A-Z0-9 character.
pub fn normalize_code(input: &str) -> String {
    input.to_uppercase().chars().filter(|c| c.is_ascii_uppercase() || c.is_ascii_digit()).collect()
}

/// XXXX-XXXX for display.
pub fn format_code(code: &str) -> String {
    let c = normalize_code(code);
    let (a, b) = c.split_at(c.len().min(4));
    format!("{a}-{b}")
}

/// Storage hash of an access code (accepts XXXX-XXXX or raw).
pub fn hash_code(code: &str, pepper: &str) -> String {
    sha256_hex(&format!("{}{}", normalize_code(code), pepper))
}

/// 32 random bytes, base64url without padding, for the QR link.
pub fn generate_link_token() -> String {
    let mut b = [0u8; 32];
    rand::rng().fill(&mut b[..]);
    URL_SAFE_NO_PAD.encode(b)
}

pub fn hash_link_token(token: &str, pepper: &str) -> String {
    sha256_hex(&format!("{token}{pepper}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_and_format() {
        assert_eq!(normalize_code(" ab-cd 23.ef "), "ABCD23EF");
        assert_eq!(format_code("abcd23ef"), "ABCD-23EF");
        assert_eq!(format_code("ABCD-23EF"), "ABCD-23EF");
    }

    #[test]
    fn generated_code_shape() {
        for _ in 0..50 {
            let c = generate_code();
            assert_eq!(c.len(), CODE_LENGTH);
            assert!(c.chars().all(|ch| CODE_ALPHABET.contains(ch)));
        }
    }

    #[test]
    fn token_shape() {
        let t = generate_link_token();
        assert_eq!(t.len(), 43);
        assert!(t.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));
        assert_ne!(t, generate_link_token());
    }

    // Expected values computed with node: sha256Hex("ABCD23EF" + "test-pepper") and sha256Hex("tok_en-123" + "test-pepper").
    #[test]
    fn known_vectors_match_typescript() {
        assert_eq!(hash_code("abcd-23ef", "test-pepper"), "353e8fc0fd1e54277bd764667deea7dde1ddbabbb6dc30c5f74ae8a5ab76acc4");
        assert_eq!(hash_code("ABCD23EF", "test-pepper"), "353e8fc0fd1e54277bd764667deea7dde1ddbabbb6dc30c5f74ae8a5ab76acc4");
        assert_eq!(hash_link_token("tok_en-123", "test-pepper"), "ce2c01e422317b88be64c0e06b92e9fb33e746ac0b1bd5190b32d596294dea22");
    }
}
