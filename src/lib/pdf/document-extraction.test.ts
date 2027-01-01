import { describe, expect, it } from "vitest";
import { extractDocumentData, getDocumentExtractionWarnings } from "./document-extraction";

describe("local PDF document text extraction", () => {
  it("extracts a labeled invoice layout and distinguishes quantity, unit rate, and line total", () => {
    const result = extractDocumentData([
      [
        "TAX INVOICE",
        "Invoice No: INV-421",
        "Invoice Date: 2026-02-26",
        "Customer Name: North Star Trading LLC",
        "Contact Person: Layla Noor",
        "Address: 10 Market Road, Sharjah",
        "Email: accounts@northstar.test",
        "Phone: 0501234567",
        "TRN: 123456789",
        "PO No: PO-883",
        "Reference: RFQ-17",
        "Quotation Ref: QT-53",
        "Project ID: TOWER-4",
        "VAT: 5%",
        "Discount: AED 10.00",
        "Payment Terms: 30 days",
        "Description Qty Unit Rate Amount",
        "Copper wire 2 Roll 12.50 25.00",
        "Switch 3 Nos. 7.00 21.00",
        "Subtotal: 46.00",
      ].join("\n"),
    ]);

    expect(result.sourceType).toBe("tax_invoice");
    expect(result.targetType).toBe("tax_invoice");
    expect(result.fields).toMatchObject({
      number: "INV-421",
      date: "2026-02-26",
      po_number: "PO-883",
      reference: "RFQ-17",
      quotation_ref: "QT-53",
      project_info: "TOWER-4",
      discount: "AED 10.00",
      vat_enabled: "true",
      vat_rate: "5",
      payment_terms: "30 days",
      customer: {
        company_name: "North Star Trading LLC",
        contact_person: "Layla Noor",
        trn: "123456789",
      },
    });
    expect(result.items).toEqual([
      { description: "Copper wire", details: "", quantity: "2", unit: "Roll", unit_price: "12.50" },
      { description: "Switch", details: "", quantity: "3", unit: "Nos.", unit_price: "7.00" },
    ]);
  });

  it("reads a delimited PO table, preserves descriptions, and leaves target selection open", () => {
    const result = extractDocumentData([
      [
        "CUSTOMER PURCHASE ORDER",
        "PO Number: CPO-204",
        "PO Date: 26/02/2026",
        "Buyer: West Bay Supplies",
        "Item | Description | Qty | Unit | Unit Price | Amount",
        "1 | Cable, 2m blue | 4 | Pcs | 1,250.00 | 5,000.00",
      ].join("\n"),
    ]);

    expect(result.sourceType).toBe("customer_po");
    expect(result.targetType).toBeNull();
    expect(result.fields.po_number).toBe("CPO-204");
    expect(result.fields.date).toBe("2026-02-26");
    expect(result.fields.customer.company_name).toBe("West Bay Supplies");
    expect(result.items[0]).toEqual({
      description: "Cable, 2m blue",
      details: "",
      quantity: "4",
      unit: "Pcs",
      unit_price: "1,250.00",
    });
    expect(getDocumentExtractionWarnings(result)).toContain("Select a JSON target document type.");
  });

  it("reads a delivery-note layout without requiring unit-price columns", () => {
    const result = extractDocumentData([
      [
        "DELIVERY NOTE",
        "Delivery Note No: DN-10",
        "Date: 2026-02-26",
        "Customer: Aster Works",
        "Delivery Address: Warehouse 4",
        "Description Qty Unit",
        "Safety gloves 3 Box",
      ].join("\n"),
    ]);

    expect(result.sourceType).toBe("delivery_note");
    expect(result.fields.delivery_address).toBe("Warehouse 4");
    expect(result.items[0]).toEqual({
      description: "Safety gloves",
      details: "",
      quantity: "3",
      unit: "Box",
      unit_price: "",
    });
  });

  it("does not guess ambiguous dates or fill absent customer and item values", () => {
    const result = extractDocumentData(["Document summary", "Date: 04/05/2026"]);
    const warnings = getDocumentExtractionWarnings(result);

    expect(result.sourceType).toBe("unknown");
    expect(result.fields.date).toBe("");
    expect(result.fields.customer.company_name).toBe("");
    expect(result.items).toEqual([]);
    expect(warnings).toContain(
      'The date "04/05/2026" is ambiguous; confirm it before generating JSON.',
    );
    expect(warnings).toContain("Customer/company name was not found.");
  });
});
