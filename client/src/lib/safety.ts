import { hashHex } from "../crypto.js";

// A safety number lets two people confirm out-of-band that no one is sitting in
// the middle swapping public keys. Both sides compute the same number from the
// same pair of public keys, so it must be symmetric: sort the keys first.

/** Format a hex digest into 12 groups of 5 decimal digits (Signal-style). */
export function formatSafetyNumber(hex: string): string {
  // Walk the hex in 4-char (16-bit) chunks, map each to a 0..99999 group.
  const groups: string[] = [];
  for (let i = 0; i < 48 && i + 4 <= hex.length; i += 4) {
    const n = parseInt(hex.slice(i, i + 4), 16) % 100000;
    groups.push(n.toString().padStart(5, "0"));
  }
  return groups.join(" ");
}

/** Deterministic, symmetric safety number for a pair of public keys. */
export function safetyNumber(pubA: string, pubB: string): string {
  const [lo, hi] = [pubA, pubB].sort();
  return formatSafetyNumber(hashHex("sotto-safety:" + lo + ":" + hi));
}
