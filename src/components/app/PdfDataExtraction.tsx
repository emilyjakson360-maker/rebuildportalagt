import { useState } from "react";
import { AlertCircle, Download, Plus, WandSparkles, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Section } from "@/components/app/fields";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DOC_LABEL, DOC_TYPES, type DocType, type Settings } from "@/lib/types";
import {
  extractDocumentData,
  getDocumentExtractionWarnings,
  type ExtractedPdfFields,
  type ExtractedPdfItem,
  type PdfDocumentExtraction,
  type PdfSourceType,
} from "@/lib/pdf/document-extraction";
import { stringifyDocumentJson } from "@/lib/pdf/document-json";

const SOURCE_LABEL: Record<PdfSourceType, string> = {
  quotation: "Quotation",
  delivery_note: "Delivery Note",
  tax_invoice: "Tax Invoice",
  customer_po: "Customer PO / PO Confirmation",
  unknown: "Unknown document type",
};

const NEW_ITEM: ExtractedPdfItem = {
  description: "",
  details: "",
  quantity: "1",
  unit: "Nos.",
  unit_price: "0",
};

type SimpleField = Exclude<keyof ExtractedPdfFields, "customer">;

export function PdfDataExtraction({ pages, settings }: { pages: string[]; settings: Settings }) {
  const [extraction, setExtraction] = useState<PdfDocumentExtraction | null>(null);
  const [jsonText, setJsonText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function runExtraction() {
    setExtraction(extractDocumentData(pages));
    setJsonText("");
    setError(null);
  }

  function updateField(key: SimpleField, value: string) {
    setExtraction((current) =>
      current ? { ...current, fields: { ...current.fields, [key]: value } } : current,
    );
    setJsonText("");
  }

  function updateCustomer(key: keyof ExtractedPdfFields["customer"], value: string) {
    setExtraction((current) =>
      current
        ? {
            ...current,
            fields: { ...current.fields, customer: { ...current.fields.customer, [key]: value } },
          }
        : current,
    );
    setJsonText("");
  }

  function updateItem(index: number, key: keyof ExtractedPdfItem, value: string) {
    setExtraction((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item, itemIndex) =>
              itemIndex === index ? { ...item, [key]: value } : item,
            ),
          }
        : current,
    );
    setJsonText("");
  }

  function addItem() {
    setExtraction((current) =>
      current ? { ...current, items: [...current.items, { ...NEW_ITEM }] } : current,
    );
    setJsonText("");
  }

  function removeItem(index: number) {
    setExtraction((current) =>
      current
        ? { ...current, items: current.items.filter((_, itemIndex) => itemIndex !== index) }
        : current,
    );
    setJsonText("");
  }

  function updateTargetType(value: string) {
    const targetType = DOC_TYPES.find((type) => type === value) ?? null;
    setExtraction((current) => (current ? { ...current, targetType } : current));
    setJsonText("");
  }

  function generateJson() {
    if (!extraction?.targetType) {
      setError("Choose the document type for the JSON output first.");
      return;
    }
    try {
      setJsonText(stringifyDocumentJson(extraction, extraction.targetType, settings));
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not generate JSON.");
    }
  }

  function downloadJson() {
    if (!jsonText || !extraction?.targetType) return;
    const blob = new Blob([jsonText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${extraction.targetType.replace("_", "-")}-extracted.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  const warnings = extraction ? getDocumentExtractionWarnings(extraction) : [];

  return (
    <div className="space-y-6">
      <Section title="Detect Document and Extract Data">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-muted-foreground">
              Identify the document and review locally extracted fields before generating JSON.
            </p>
            {extraction && (
              <p className="mt-2 text-sm font-medium">
                Detected source: {SOURCE_LABEL[extraction.sourceType]}
              </p>
            )}
          </div>
          <Button type="button" onClick={runExtraction}>
            <WandSparkles aria-hidden /> Extract Data
          </Button>
        </div>

        {extraction && (
          <div className="mt-5 space-y-5">
            <Field label="JSON target document type" htmlFor="pdf-json-target">
              <select
                id="pdf-json-target"
                value={extraction.targetType ?? ""}
                onChange={(event) => updateTargetType(event.currentTarget.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Choose a target type…</option>
                {DOC_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {DOC_LABEL[type]}
                  </option>
                ))}
              </select>
            </Field>

            {extraction.sourceType === "customer_po" && (
              <p className="rounded-md border border-brand/40 bg-brand/10 px-3 py-2 text-sm">
                Customer PO is a source document, not an existing document template. Choose the
                target form type above; only that template’s supported fields will be generated.
              </p>
            )}

            {warnings.length > 0 && (
              <Alert>
                <AlertCircle className="h-4 w-4" aria-hidden />
                <AlertTitle>Review missing or uncertain information</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4">
                    {warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            <Section title="Customer Information" className="shadow-none">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Customer / company name" htmlFor="pdf-customer-company">
                  <Input
                    id="pdf-customer-company"
                    value={extraction.fields.customer.company_name}
                    onChange={(event) => updateCustomer("company_name", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Contact person" htmlFor="pdf-customer-contact">
                  <Input
                    id="pdf-customer-contact"
                    value={extraction.fields.customer.contact_person}
                    onChange={(event) =>
                      updateCustomer("contact_person", event.currentTarget.value)
                    }
                  />
                </Field>
                <Field label="Address" htmlFor="pdf-customer-address">
                  <Textarea
                    id="pdf-customer-address"
                    rows={2}
                    value={extraction.fields.customer.address}
                    onChange={(event) => updateCustomer("address", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Email" htmlFor="pdf-customer-email">
                  <Input
                    id="pdf-customer-email"
                    type="email"
                    value={extraction.fields.customer.email}
                    onChange={(event) => updateCustomer("email", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Phone" htmlFor="pdf-customer-phone">
                  <Input
                    id="pdf-customer-phone"
                    value={extraction.fields.customer.phone}
                    onChange={(event) => updateCustomer("phone", event.currentTarget.value)}
                  />
                </Field>
                <Field label="TRN" htmlFor="pdf-customer-trn">
                  <Input
                    id="pdf-customer-trn"
                    value={extraction.fields.customer.trn}
                    onChange={(event) => updateCustomer("trn", event.currentTarget.value)}
                  />
                </Field>
              </div>
            </Section>

            <Section title="Document Information" className="shadow-none">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Source document number" htmlFor="pdf-document-number">
                  <Input
                    id="pdf-document-number"
                    value={extraction.fields.number}
                    onChange={(event) => updateField("number", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Document date" htmlFor="pdf-document-date">
                  <Input
                    id="pdf-document-date"
                    type="date"
                    value={extraction.fields.date}
                    onChange={(event) => updateField("date", event.currentTarget.value)}
                  />
                </Field>
                <Field label="PO number" htmlFor="pdf-po-number">
                  <Input
                    id="pdf-po-number"
                    value={extraction.fields.po_number}
                    onChange={(event) => updateField("po_number", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Reference" htmlFor="pdf-reference">
                  <Input
                    id="pdf-reference"
                    value={extraction.fields.reference}
                    onChange={(event) => updateField("reference", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Quotation reference" htmlFor="pdf-quotation-reference">
                  <Input
                    id="pdf-quotation-reference"
                    value={extraction.fields.quotation_ref}
                    onChange={(event) => updateField("quotation_ref", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Delivery address" htmlFor="pdf-delivery-address">
                  <Textarea
                    id="pdf-delivery-address"
                    rows={2}
                    value={extraction.fields.delivery_address}
                    onChange={(event) => updateField("delivery_address", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Project information" htmlFor="pdf-project-info">
                  <Input
                    id="pdf-project-info"
                    value={extraction.fields.project_info}
                    onChange={(event) => updateField("project_info", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Discount (amount)" htmlFor="pdf-discount">
                  <Input
                    id="pdf-discount"
                    inputMode="decimal"
                    value={extraction.fields.discount}
                    onChange={(event) => updateField("discount", event.currentTarget.value)}
                  />
                </Field>
                <Field label="VAT status" htmlFor="pdf-vat-status">
                  <select
                    id="pdf-vat-status"
                    value={extraction.fields.vat_enabled}
                    onChange={(event) => updateField("vat_enabled", event.currentTarget.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="">Not clear</option>
                    <option value="true">VAT enabled</option>
                    <option value="false">VAT not applicable</option>
                  </select>
                </Field>
                <Field label="VAT rate (%)" htmlFor="pdf-vat-rate">
                  <Input
                    id="pdf-vat-rate"
                    inputMode="decimal"
                    value={extraction.fields.vat_rate}
                    onChange={(event) => updateField("vat_rate", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Payment terms" htmlFor="pdf-payment-terms">
                  <Textarea
                    id="pdf-payment-terms"
                    rows={2}
                    value={extraction.fields.payment_terms}
                    onChange={(event) => updateField("payment_terms", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Quotation terms" htmlFor="pdf-terms">
                  <Textarea
                    id="pdf-terms"
                    rows={2}
                    value={extraction.fields.terms}
                    onChange={(event) => updateField("terms", event.currentTarget.value)}
                  />
                </Field>
                <Field label="Notes" htmlFor="pdf-notes">
                  <Textarea
                    id="pdf-notes"
                    rows={2}
                    value={extraction.fields.notes}
                    onChange={(event) => updateField("notes", event.currentTarget.value)}
                  />
                </Field>
              </div>
            </Section>

            <Section title="Line Items" className="shadow-none">
              <div className="space-y-4">
                {extraction.items.map((item, index) => (
                  <div key={index} className="rounded-lg border bg-background p-3">
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-sm font-medium">Item {index + 1}</p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove item ${index + 1}`}
                        onClick={() => removeItem(index)}
                      >
                        <X aria-hidden />
                      </Button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Description" htmlFor={`pdf-item-${index}-description`}>
                        <Input
                          id={`pdf-item-${index}-description`}
                          value={item.description}
                          onChange={(event) =>
                            updateItem(index, "description", event.currentTarget.value)
                          }
                        />
                      </Field>
                      <Field label="Details" htmlFor={`pdf-item-${index}-details`}>
                        <Textarea
                          id={`pdf-item-${index}-details`}
                          rows={2}
                          value={item.details}
                          onChange={(event) =>
                            updateItem(index, "details", event.currentTarget.value)
                          }
                        />
                      </Field>
                      <Field label="Quantity" htmlFor={`pdf-item-${index}-quantity`}>
                        <Input
                          id={`pdf-item-${index}-quantity`}
                          inputMode="decimal"
                          value={item.quantity}
                          onChange={(event) =>
                            updateItem(index, "quantity", event.currentTarget.value)
                          }
                        />
                      </Field>
                      <Field label="Unit" htmlFor={`pdf-item-${index}-unit`}>
                        <Input
                          id={`pdf-item-${index}-unit`}
                          value={item.unit}
                          onChange={(event) => updateItem(index, "unit", event.currentTarget.value)}
                        />
                      </Field>
                      <Field label="Unit price" htmlFor={`pdf-item-${index}-price`}>
                        <Input
                          id={`pdf-item-${index}-price`}
                          inputMode="decimal"
                          value={item.unit_price}
                          onChange={(event) =>
                            updateItem(index, "unit_price", event.currentTarget.value)
                          }
                        />
                      </Field>
                    </div>
                  </div>
                ))}
                <Button type="button" variant="outline" onClick={addItem}>
                  <Plus aria-hidden /> Add item
                </Button>
              </div>
            </Section>

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={generateJson} disabled={!extraction.targetType}>
                Generate JSON
              </Button>
              <Button type="button" variant="outline" onClick={downloadJson} disabled={!jsonText}>
                <Download aria-hidden /> Download JSON
              </Button>
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" aria-hidden />
                <AlertTitle>Could not generate JSON</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {jsonText && (
              <Section title="Generated JSON">
                <Textarea
                  aria-label="Generated JSON preview"
                  readOnly
                  value={jsonText}
                  rows={18}
                  className="bg-surface font-mono text-xs leading-relaxed"
                />
              </Section>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}
