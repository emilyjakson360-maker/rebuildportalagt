import { describe, expect, it } from "vitest";
import { nextAvailableDocNumber } from "./numbering";

describe("next available document number", () => {
  it("uses the configured next sequence when it is free", () => {
    expect(
      nextAvailableDocNumber({ format: "QT-{SEQ}", next: 4, pad: 4 }, []),
    ).toBe("QT-0004");
  });

  it("skips numbers already reserved in Cloud, regardless of case", () => {
    expect(
      nextAvailableDocNumber(
        { format: "QT-{SEQ}", next: 1, pad: 4 },
        ["qt-0001", "QT-0002"],
      ),
    ).toBe("QT-0003");
  });

  it("preserves date tokens while advancing the sequence", () => {
    expect(
      nextAvailableDocNumber(
        { format: "QT-{YYYY}-{SEQ}", next: 1, pad: 3 },
        ["QT-2026-001"],
        new Date("2026-12-31T12:00:00Z"),
      ),
    ).toBe("QT-2026-002");
  });
});
