import type { NumberingRule } from "./types";

/**
 * Builds a document number from a format string.
 * Tokens: {SEQ} running number (zero padded), {YYYY} year, {YY} short year, {MM} month.
 * If the format has no {SEQ}, the number is appended at the end.
 */
export function formatDocNumber(format: string, seq: number, pad: number, date: Date = new Date()): string {
  const seqStr = String(Math.max(0, Math.floor(seq))).padStart(Math.max(0, Math.min(10, pad)), "0");
  const fmt = format.includes("{SEQ}") ? format : `${format}{SEQ}`;
  return fmt
    .replaceAll("{YYYY}", String(date.getFullYear()))
    .replaceAll("{YY}", String(date.getFullYear()).slice(-2))
    .replaceAll("{MM}", String(date.getMonth() + 1).padStart(2, "0"))
    .replaceAll("{SEQ}", seqStr);
}

export function nextAvailableDocNumber(
  rule: NumberingRule,
  usedNumbers: Iterable<string>,
  date = new Date(),
): string {
  const used = new Set(Array.from(usedNumbers, (number) => number.trim().toLowerCase()));
  let sequence = Number.isSafeInteger(rule.next) && rule.next > 0 ? rule.next : 1;
  for (;;) {
    const candidate = formatDocNumber(rule.format, sequence, rule.pad, date);
    if (!used.has(candidate.trim().toLowerCase())) return candidate;
    sequence += 1;
    if (!Number.isSafeInteger(sequence)) {
      throw new Error("No available document number remains in this numbering sequence.");
    }
  }
}
