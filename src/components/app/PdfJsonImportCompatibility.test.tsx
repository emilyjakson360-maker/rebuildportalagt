import { fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { JsonImportDialog } from "@/components/app/JsonImportDialog";
import { computeTotals } from "@/lib/calc";
import { blankDocument, DEFAULT_SETTINGS } from "@/lib/defaults";
import { jsonTemplate } from "@/lib/json-import";
import type { DocType, DocumentRecord } from "@/lib/types";
import { PdfDataExtraction } from "./PdfDataExtraction";

const quotationText = [
  "QUOTATION",
  "Quotation No: QT-120",
  "Quotation Date: 2026-02-26",
  "Customer Name: Example Trading LLC",
  "Contact Person: Amina Rahman",
  "Customer Address: 10 Market Road, Sharjah",
  "Email: amina@example.test",
  "Phone: 0501234567",
  "TRN: 123456789",
  "Reference: RFQ-17",
  "Validity: 14 days",
  "Quotation Terms: Payment within 30 days",
  "VAT: 5%",
  "Discount: AED 10",
  "Item | Description | Details | Qty | Unit | Unit Price | Amount",
  "1 | Power cable | 2m copper | 2 | Roll | 25 | 50",
  "2 | Switch | 1P | 3 | Nos. | 7.5 | 22.5",
].join("\n");

const deliveryNoteText = [
  "DELIVERY NOTE",
  "Delivery Note No: DN-120",
  "Date: 2026-02-26",
  "Customer Name: Example Trading LLC",
  "Contact Person: Amina Rahman",
  "Customer Address: 10 Market Road, Sharjah",
  "Email: amina@example.test",
  "Phone: 0501234567",
  "TRN: 123456789",
  "Reference: RFQ-18",
  "Quotation Ref: QT-119",
  "Delivery Address: Unit 5, Sharjah",
  "Item | Description | Details | Qty | Unit | Unit Price | Amount",
  "1 | Power cable | 2m copper | 2 | Roll | 25 | 50",
  "2 | Switch | 1P | 3 | Nos. | 7.5 | 22.5",
].join("\n");

const invoiceText = [
  "TAX INVOICE",
  "Invoice No: INV-120",
  "Invoice Date: 2026-02-26",
  "Customer Name: Example Trading LLC",
  "Contact Person: Amina Rahman",
  "Customer Address: 10 Market Road, Sharjah",
  "Email: amina@example.test",
  "Phone: 0501234567",
  "TRN: 123456789",
  "PO No: PO-883",
  "Quotation Ref: QT-119",
  "Project ID: PROJECT-7",
  "VAT: 5%",
  "Discount: AED 10",
  "Payment Terms: 30 days",
  "Item | Description | Details | Qty | Unit | Unit Price | Amount",
  "1 | Power cable | 2m copper | 2 | Roll | 25 | 50",
  "2 | Switch | 1P | 3 | Nos. | 7.5 | 22.5",
].join("\n");

const purchaseOrderText = [
  "CUSTOMER PURCHASE ORDER CONFIRMATION",
  "PO No: CPO-88",
  "PO Date: 2026-02-26",
  "Customer Name: Example Trading LLC",
  "Contact Person: Amina Rahman",
  "Customer Address: 10 Market Road, Sharjah",
  "Email: amina@example.test",
  "Phone: 0501234567",
  "TRN: 123456789",
  "Reference: RFQ-PO-22",
  "Quotation Reference: QT-PO-17",
  "Delivery Address: Unit 5, Sharjah",
  "Project ID: PROJECT-PO-7",
  "VAT: 5%",
  "Discount: AED 10",
  "Payment Terms: 30 days",
  "Item | Description | Details | Qty | Unit | Unit Price | Amount",
  "1 | Power cable | 2m copper | 2 | Roll | 25 | 50",
  "2 | Switch | 1P | 3 | Nos. | 7.5 | 22.5",
].join("\n");

function importGeneratedJson(source: string, type: DocType, current?: DocumentRecord) {
  const formDoc = current ?? blankDocument(type, DEFAULT_SETTINGS);
  let imported: DocumentRecord | null = null;
  const view = render(
    <>
      <PdfDataExtraction pages={[source]} settings={DEFAULT_SETTINGS} />
      <JsonImportDialog doc={formDoc} onImport={(next) => (imported = next)} />
    </>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Extract Data" }));
  const target = screen.getByLabelText("JSON target document type") as HTMLSelectElement;
  if (target.value !== type) fireEvent.change(target, { target: { value: type } });
  fireEvent.click(screen.getByRole("button", { name: "Generate JSON" }));

  const generatedText = (screen.getByLabelText("Generated JSON preview") as HTMLTextAreaElement)
    .value;
  const generated = JSON.parse(generatedText) as Record<string, unknown>;

  fireEvent.click(screen.getByRole("button", { name: "Import Data" }));
  fireEvent.change(screen.getByLabelText("Completed JSON"), {
    target: { value: generatedText },
  });
  fireEvent.click(screen.getByRole("button", { name: "Import & Fill Form" }));

  return { generated, imported, view };
}

describe("PDF-generated JSON through the existing import dialog", () => {
  it.each([
    ["quotation", quotationText],
    ["delivery_note", deliveryNoteText],
    ["tax_invoice", invoiceText],
  ] as const)(
    "round-trips an extracted %s with the exact template fields",
    (type, source) => {
      const { generated, imported, view } = importGeneratedJson(source, type);
      const actual = imported as DocumentRecord | null;
      const generatedItems = generated["items"] as Record<string, unknown>[];

      expect(Object.keys(generated)).toEqual(
        Object.keys(jsonTemplate(type, blankDocument(type, DEFAULT_SETTINGS))),
      );
      expect(actual).not.toBeNull();
      expect(actual?.customer).toMatchObject({
        company_name: "Example Trading LLC",
        contact_person: "Amina Rahman",
        address: "10 Market Road, Sharjah",
        email: "amina@example.test",
        phone: "0501234567",
      });
      expect(
        actual?.items.map(({ description, details, quantity, unit, unit_price }) => ({
          description,
          details,
          quantity,
          unit,
          unit_price,
        })),
      ).toEqual([
        {
          description: "Power cable",
          details: "2m copper",
          quantity: 2,
          unit: "Roll",
          unit_price: type === "delivery_note" ? 0 : 25,
        },
        {
          description: "Switch",
          details: "1P",
          quantity: 3,
          unit: "Nos.",
          unit_price: type === "delivery_note" ? 0 : 7.5,
        },
      ]);

      if (type === "quotation") {
        expect(actual?.number).toBe("QT-120");
        expect(actual?.date).toBe("2026-02-26");
        expect(actual?.customer.trn).toBe("123456789");
        expect(actual?.reference).toBe("RFQ-17");
        expect(actual?.validity).toBe("14 days");
        expect(actual?.terms).toBe("Payment within 30 days");
        expect(actual?.vat_enabled).toBe(true);
        expect(actual?.vat_rate).toBe(5);
        expect(actual?.discount).toBe(10);
        expect(generatedItems[0]).toHaveProperty("unit_price", 25);
      } else if (type === "delivery_note") {
        expect(actual?.number).toBe("DN-120");
        expect(actual?.date).toBe("2026-02-26");
        expect(actual?.customer.trn).toBe("");
        expect(actual?.reference).toBe("RFQ-18");
        expect(actual?.quotation_ref).toBe("QT-119");
        expect(actual?.delivery_address).toBe("Unit 5, Sharjah");
        expect(generated).not.toHaveProperty("vat_rate");
        expect(generatedItems[0]).not.toHaveProperty("unit_price");
      } else {
        expect(actual?.number).toBe("INV-120");
        expect(actual?.date).toBe("2026-02-26");
        expect(actual?.customer.trn).toBe("123456789");
        expect(actual?.reference).toBe("PO-883");
        expect(actual?.quotation_ref).toBe("QT-119");
        expect(actual?.project_id).toBe("PROJECT-7");
        expect(actual?.payment_terms).toBe("30 days");
        expect(actual?.vat_enabled).toBe(true);
        expect(actual?.vat_rate).toBe(5);
        expect(actual?.discount).toBe(10);
        expect(generatedItems[0]).toHaveProperty("unit_price", 25);
      }

      expect(actual?.totals).toEqual(
        computeTotals(
          actual?.items ?? [],
          actual?.discount ?? 0,
          actual?.vat_enabled ?? false,
          actual?.vat_rate ?? 0,
        ),
      );
      view.unmount();
    },
    15_000,
  );

  it.each(["quotation", "delivery_note", "tax_invoice"] as const)(
    "converts a Customer PO into a %s using only supported fields",
    (type) => {
      const { generated, imported, view } = importGeneratedJson(purchaseOrderText, type);
      const actual = imported as DocumentRecord | null;
      const items = generated["items"] as Record<string, unknown>[];

      expect(
        screen.getByText("Detected source: Customer PO / PO Confirmation"),
      ).toBeInTheDocument();
      expect(Object.keys(generated)).toEqual(
        Object.keys(jsonTemplate(type, blankDocument(type, DEFAULT_SETTINGS))),
      );
      expect(actual).not.toBeNull();
      expect(screen.queryByText(/The PO date will not be used as the new/)).not.toBeInTheDocument();
      expect(actual?.number).not.toBe("CPO-88");
      expect(actual?.date).not.toBe("2026-02-26");
      expect(generated["number"]).toBe("");
      expect(generated["date"]).toBe("");
      expect(actual?.customer.company_name).toBe("Example Trading LLC");
      expect(actual?.customer.trn).toBe(type === "delivery_note" ? "" : "123456789");
      expect(
        actual?.items.map(({ description, details, quantity, unit, unit_price }) => ({
          description,
          details,
          quantity,
          unit,
          unit_price,
        })),
      ).toEqual([
        {
          description: "Power cable",
          details: "2m copper",
          quantity: 2,
          unit: "Roll",
          unit_price: type === "delivery_note" ? 0 : 25,
        },
        {
          description: "Switch",
          details: "1P",
          quantity: 3,
          unit: "Nos.",
          unit_price: type === "delivery_note" ? 0 : 7.5,
        },
      ]);
      expect(actual?.discount).toBe(0);

      if (type === "tax_invoice") {
        expect(actual?.reference).toBe("CPO-88");
        expect(actual?.quotation_ref).toBe("");
        expect(actual?.project_id).toBe("");
        expect(actual?.payment_terms).toBe(
          blankDocument("tax_invoice", DEFAULT_SETTINGS).payment_terms,
        );
        expect(actual?.vat_enabled).toBe(true);
        expect(actual?.vat_rate).toBe(5);
        expect(items[0]).toHaveProperty("unit_price", 25);
      } else if (type === "quotation") {
        expect(actual?.reference).toBe("RFQ-PO-22");
        expect(actual?.terms).toBe(blankDocument("quotation", DEFAULT_SETTINGS).terms);
        expect(actual?.vat_enabled).toBe(true);
        expect(actual?.vat_rate).toBe(5);
        expect(generated).not.toHaveProperty("number", "CPO-88");
        expect(items[0]).toHaveProperty("unit_price", 25);
      } else {
        expect(actual?.reference).toBe("RFQ-PO-22");
        expect(actual?.vat_enabled).toBe(false);
        expect(generated).not.toHaveProperty("vat_enabled");
        expect(generated).not.toHaveProperty("vat_rate");
        expect(generated).not.toHaveProperty("discount");
        expect(items[0]).not.toHaveProperty("unit_price");
      }

      expect(actual?.totals).toEqual(
        computeTotals(
          actual?.items ?? [],
          actual?.discount ?? 0,
          actual?.vat_enabled ?? false,
          actual?.vat_rate ?? 0,
        ),
      );
      view.unmount();
    },
  );

  it("keeps the existing form defaults when the PDF has no values or item rows", () => {
    const current = {
      ...blankDocument("quotation", DEFAULT_SETTINGS),
      number: "CURRENT-QT",
      date: "2026-03-01",
      notes: "Existing note",
      terms: "Existing quotation terms",
      payment_terms: "Existing payment terms",
      customer: {
        ...blankDocument("quotation", DEFAULT_SETTINGS).customer,
        company_name: "Existing customer",
      },
    };
    const { generated, imported, view } = importGeneratedJson(
      "Unrecognized layout\nNo labeled fields or item table",
      "quotation",
      current,
    );
    const actual = imported as DocumentRecord | null;

    expect(generated["items"]).toEqual([]);
    expect(actual?.number).toBe(current.number);
    expect(actual?.date).toBe(current.date);
    expect(actual?.notes).toBe(current.notes);
    expect(actual?.terms).toBe(current.terms);
    expect(actual?.payment_terms).toBe(current.payment_terms);
    expect(actual?.customer.company_name).toBe(current.customer.company_name);
    expect(actual?.items).toEqual(current.items);
    expect(actual?.totals).toEqual(
      computeTotals(current.items, current.discount, current.vat_enabled, current.vat_rate),
    );
    view.unmount();
  });

  it("shows invalid JSON errors and warns about unsupported fields through the dialog", () => {
    const current = blankDocument("delivery_note", DEFAULT_SETTINGS);
    const onImport = vi.fn();
    const warningToast = vi.spyOn(toast, "success");
    render(<JsonImportDialog doc={current} onImport={onImport} />);

    fireEvent.click(screen.getByRole("button", { name: "Import Data" }));
    fireEvent.change(screen.getByLabelText("Completed JSON"), { target: { value: "{ invalid" } });
    fireEvent.click(screen.getByRole("button", { name: "Import & Fill Form" }));
    expect(screen.getByRole("alert")).toHaveTextContent("This is not valid JSON");
    expect(onImport).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Completed JSON"), {
      target: {
        value: JSON.stringify({
          type: "delivery_note",
          customer: { company_name: "Example", trn: "123456789" },
          custom_field: "ignored",
          items: [{ description: "Cable", details: "", quantity: 1, unit: "Roll", unit_price: 25 }],
        }),
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import & Fill Form" }));

    expect(onImport).toHaveBeenCalledOnce();
    expect(warningToast).toHaveBeenCalledWith(
      "Delivery Note form filled from JSON.",
      expect.objectContaining({
        description: expect.stringContaining('"custom_field" is not used on a Delivery Note'),
      }),
    );
    expect(warningToast).toHaveBeenCalledWith(
      "Delivery Note form filled from JSON.",
      expect.objectContaining({
        description: expect.stringContaining('Product field "unit_price" is not used'),
      }),
    );
    warningToast.mockRestore();
  });
});
