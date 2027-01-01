import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/defaults";
import { PdfDataExtraction } from "./PdfDataExtraction";

describe("PDF data extraction UI", () => {
  it("lets a user choose a PO target, edit extracted fields, and generate compatible JSON", () => {
    const text = [
      "CUSTOMER PURCHASE ORDER",
      "PO No: PO-883",
      "PO Date: 2026-02-26",
      "Customer Name: Example Trading",
      "Item | Description | Qty | Unit | Unit Price | Amount",
      "1 | Cable, 2m | 2 | Roll | 25.00 | 50.00",
    ].join("\n");
    render(<PdfDataExtraction pages={[text]} settings={DEFAULT_SETTINGS} />);

    fireEvent.click(screen.getByRole("button", { name: "Extract Data" }));
    expect(screen.getByText("Detected source: Customer PO / PO Confirmation")).toBeInTheDocument();
    expect(screen.getByText("Select a JSON target document type.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("JSON target document type"), {
      target: { value: "tax_invoice" },
    });
    fireEvent.change(screen.getByLabelText("Customer / company name"), {
      target: { value: "Corrected Trading LLC" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Cable, 2m (verified)" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate JSON" }));

    const generated = JSON.parse(
      (screen.getByLabelText("Generated JSON preview") as HTMLTextAreaElement).value,
    ) as Record<string, unknown>;
    const customer = generated["customer"] as Record<string, unknown>;
    const items = generated["items"] as Record<string, unknown>[];
    expect(generated["type"]).toBe("tax_invoice");
    expect(generated["reference"]).toBe("PO-883");
    expect(generated["number"]).toBe("");
    expect(generated["date"]).toBe("");
    expect(customer["company_name"]).toBe("Corrected Trading LLC");
    expect(items[0]).toMatchObject({
      description: "Cable, 2m (verified)",
      quantity: 2,
      unit: "Roll",
      unit_price: 25,
    });
    expect(generated).not.toHaveProperty("po_number");
    expect(generated).not.toHaveProperty("totals");
    expect(screen.getByRole("button", { name: "Download JSON" })).toBeEnabled();
  });
});
