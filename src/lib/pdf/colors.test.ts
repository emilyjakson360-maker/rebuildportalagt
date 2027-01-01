import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../defaults";
import { documentColors, headerTriangleAccent } from "./generate";

describe("document accent colors", () => {
  it("keeps the original corporate palette unless a custom accent is selected", () => {
    const original = documentColors(DEFAULT_SETTINGS, "corporate");
    const custom = documentColors({ ...DEFAULT_SETTINGS, document_color: "#26704a" }, "corporate");

    expect(custom.head.red).toBeCloseTo(38 / 255);
    expect(custom.head.green).toBeCloseTo(112 / 255);
    expect(custom.head.blue).toBeCloseTo(74 / 255);
    expect(custom.head).not.toEqual(original.head);
    expect(custom.navy).toEqual(original.navy);
    expect(custom.red).toEqual(original.red);
    expect(custom.orange).toEqual(original.orange);
    expect(custom.grand).not.toEqual(original.grand);
  });

  it("keeps minimalist non-gold colors intact when applying a custom accent", () => {
    const original = documentColors(DEFAULT_SETTINGS, "minimalist");
    const custom = documentColors({ ...DEFAULT_SETTINGS, document_color: "#26704a" }, "minimalist");

    expect(custom.head).toEqual(original.head);
    expect(custom.navy).toEqual(original.navy);
    expect(custom.grand).not.toEqual(original.grand);
  });

  it("applies a custom accent to header triangles without changing the minimalist palette", () => {
    const original = documentColors(DEFAULT_SETTINGS, "minimalist");
    const customSettings = { ...DEFAULT_SETTINGS, document_color: "#26704a" };
    const custom = documentColors(customSettings, "minimalist");
    const triangle = headerTriangleAccent(customSettings, custom.head);

    expect(triangle.red).toBeCloseTo(38 / 255);
    expect(triangle.green).toBeCloseTo(112 / 255);
    expect(triangle.blue).toBeCloseTo(74 / 255);
    expect(custom.head).toEqual(original.head);
  });
});
