/** Up to two letters for a person's round badge. Whole Tamil letters are kept, vowel signs included. */
export function initials(name: string): string {
  const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const words = name.trim().split(/\s+/).filter(Boolean);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return picked.map((w) => [...letters.segment(w)][0].segment.toLocaleUpperCase()).join("");
}
