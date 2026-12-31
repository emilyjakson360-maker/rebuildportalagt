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

export function nextRandomDocNumber(
  prefix: "QT-AGT" | "DN-AGT",
  usedNumbers: Iterable<string>,
  date = new Date(),
): string {
  const used = new Set(Array.from(usedNumbers, (number) => number.trim().toUpperCase()));
  const year = String(date.getFullYear()).slice(-2);

  for (let attempt = 0; attempt < 100000; attempt += 1) {
    let randomBytes: Uint32Array;
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      randomBytes = new Uint32Array(2);
      crypto.getRandomValues(randomBytes);
    } else {
      randomBytes = new Uint32Array([
        Math.floor(Math.random() * 4294967296),
        Math.floor(Math.random() * 4294967296),
      ]);
    }

    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const digit = "0123456789";
    const first = (randomBytes[0] ?? 0) % 100;
    const letterCount = first % 2 === 0 ? 1 : 2;
    const positions = new Set<number>();
    const second = (randomBytes[1] ?? 0);
    while (positions.size < letterCount) {
      positions.add((second + positions.size * 17) % 5);
    }

    const chars: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      if (positions.has(index)) {
        chars.push(alphabet[(second + index * 11) % alphabet.length] ?? "A");
      } else {
        chars.push(digit[(second + index * 7) % digit.length] ?? "0");
      }
    }
    const candidate = `${prefix}-${chars.join("")}-${year}`;
    if (!used.has(candidate)) return candidate;
  }

  throw new Error(`No unique ${prefix} document number remains for ${year}.`);
}
