import { z } from "zod";
import { integerToWords, round2, todayISO } from "./calc";

export const MAX_SOA_INVOICES = 14;
const STORAGE_KEY = "ain-statement-of-account-drafts";
const DEFAULT_SOA_SUBJECT = "Request for payment processing of the below invoices";
const DEFAULT_SOA_PAYMENT_NOTE =
  "Kindly process the payment of the above invoices as per the agreed payment terms.";
type SoaStorage = Pick<Storage, "getItem" | "setItem">;

const SoaJsonInvoiceSchema = z.object({
  invoice_number: z.string().trim().min(1, "Enter an invoice number for every invoice row."),
  po_number: z.string().optional().default(""),
  amount: z.number().finite().nonnegative(),
});

const SoaJsonSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date in YYYY-MM-DD format."),
  currency: z.string().trim().min(1, "Enter a currency.").max(8),
  customer_name: z.string().trim().min(1, "Enter the customer or department name."),
  customer_address: z.string().optional().default(""),
  subject: z.string().optional().default(DEFAULT_SOA_SUBJECT),
  payment_note: z.string().optional().default(DEFAULT_SOA_PAYMENT_NOTE),
  invoices: z
    .array(SoaJsonInvoiceSchema)
    .min(1, "Add at least one invoice row.")
    .max(MAX_SOA_INVOICES),
});

export const SoaInvoiceSchema = z.object({
  id: z.string().min(1),
  invoice_number: z.string(),
  po_number: z.string(),
  amount: z.number().finite().nonnegative(),
});

export const StatementOfAccountSchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency: z.string().min(1),
  customer_name: z.string(),
  customer_address: z.string(),
  subject: z.string(),
  payment_note: z.string(),
  invoices: z.array(SoaInvoiceSchema).min(1).max(MAX_SOA_INVOICES),
  created_at: z.string(),
  updated_at: z.string(),
});

export type SoaInvoice = z.infer<typeof SoaInvoiceSchema>;
export type StatementOfAccount = z.infer<typeof StatementOfAccountSchema>;

export function newSoaId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function blankSoa(): StatementOfAccount {
  const now = new Date().toISOString();
  return {
    id: newSoaId(),
    date: todayISO(),
    currency: "AED",
    customer_name: "",
    customer_address: "",
    subject: DEFAULT_SOA_SUBJECT,
    payment_note: DEFAULT_SOA_PAYMENT_NOTE,
    invoices: [{ id: newSoaId(), invoice_number: "", po_number: "", amount: 0 }],
    created_at: now,
    updated_at: now,
  };
}

export function statementOfAccountJsonTemplate(): string {
  return JSON.stringify(
    {
      date: todayISO(),
      currency: "AED",
      customer_name: "",
      customer_address: "",
      subject: DEFAULT_SOA_SUBJECT,
      payment_note: DEFAULT_SOA_PAYMENT_NOTE,
      invoices: [{ invoice_number: "", po_number: "", amount: 0 }],
    },
    null,
    2,
  );
}

export type StatementOfAccountJsonImport =
  { ok: true; statement: StatementOfAccount } | { ok: false; error: string };

export function importStatementOfAccountJson(
  text: string,
  current: StatementOfAccount,
): StatementOfAccountJsonImport {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: "The selected file is not valid JSON." };
  }
  const parsed = SoaJsonSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "The JSON does not match the SOA template.",
    };
  }
  return {
    ok: true,
    statement: {
      ...current,
      ...parsed.data,
      invoices: parsed.data.invoices.map((invoice, index) => ({
        id: current.invoices[index]?.id ?? newSoaId(),
        ...invoice,
      })),
    },
  };
}

export function totalOutstanding(invoices: readonly SoaInvoice[]): number {
  return round2(invoices.reduce((sum, invoice) => sum + invoice.amount, 0));
}

export function populatedSoaInvoices(invoices: readonly SoaInvoice[]): SoaInvoice[] {
  return invoices.filter(
    (invoice) =>
      invoice.invoice_number.trim() !== "" ||
      invoice.po_number.trim() !== "" ||
      invoice.amount !== 0,
  );
}

export function soaAmountInWords(amount: number, currency: string): string {
  const value = round2(Math.max(0, amount));
  const whole = Math.floor(value);
  const fractional = Math.round((value - whole) * 100);
  const fractionLabel = currency.trim().toUpperCase() === "AED" ? "Fils" : "Cents";
  const words = `${currency.trim().toUpperCase()} ${integerToWords(whole)}${
    fractional ? ` and ${integerToWords(fractional)} ${fractionLabel}` : ""
  } Only.`;
  return words;
}

export function validateStatementOfAccount(soa: StatementOfAccount): string | null {
  const parsed = StatementOfAccountSchema.safeParse(soa);
  if (!parsed.success) return parsed.error.issues[0]?.message ?? "Check the statement details.";
  if (!soa.customer_name.trim()) return "Enter the customer or department name.";
  if (!soa.currency.trim()) return "Enter a currency.";
  if (soa.invoices.some((invoice) => !invoice.invoice_number.trim())) {
    return "Enter an invoice number for every statement row.";
  }
  return null;
}

function requireBrowserStorage(): SoaStorage {
  if (typeof window === "undefined") throw new Error("Browser storage is unavailable.");
  return window.localStorage;
}

export function listSoaDrafts(storage = requireBrowserStorage()): StatementOfAccount[] {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("Saved SOA drafts could not be read because the browser data is invalid.");
  }
  const parsed = z.array(StatementOfAccountSchema).safeParse(value);
  if (!parsed.success)
    throw new Error("Saved SOA drafts contain invalid data and were not changed.");
  return parsed.data.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function saveSoaDraft(
  soa: StatementOfAccount,
  storage = requireBrowserStorage(),
): StatementOfAccount {
  const parsed = StatementOfAccountSchema.safeParse(soa);
  if (!parsed.success)
    throw new Error(parsed.error.issues[0]?.message ?? "Check the statement details.");
  const drafts = listSoaDrafts(storage);
  const now = new Date().toISOString();
  const saved = {
    ...soa,
    created_at: drafts.find((draft) => draft.id === soa.id)?.created_at ?? soa.created_at,
    updated_at: now,
  };
  const next = [saved, ...drafts.filter((draft) => draft.id !== soa.id)];
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (error) {
    if (error instanceof Error && error.name === "QuotaExceededError") {
      throw new Error("Browser storage is full. Remove an old SOA draft and try again.");
    }
    throw error;
  }
  return saved;
}

export function deleteSoaDraft(id: string, storage = requireBrowserStorage()): void {
  const drafts = listSoaDrafts(storage);
  storage.setItem(STORAGE_KEY, JSON.stringify(drafts.filter((draft) => draft.id !== id)));
}
