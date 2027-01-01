import type { Customer, DocumentRecord, Settings } from "./types";
import { DEFAULT_SETTINGS } from "./defaults";
import {
  cloudRows,
  cloudDocument,
  cloudQuotationRows,
  cloudQuotation,
  saveCloudDocument,
  saveCloudQuotation,
  removeCloudDocument,
  removeCloudQuotation,
  currentUser,
  copyLocalDocuments,
  copyLocalQuotations,
} from "./cloud-documents";
import { validateDocument } from "./document-validation";
import { poRepository, type PoRecord } from "./po-store";

/**
 * Quotations, invoices and delivery notes save to authenticated Cloud; customers and
 * settings stay local. Use Company Settings backup/restore to move local data.
 */

const DB_NAME = "ain-documents";
const DB_VERSION = 1;
type StoreName = "documents" | "customers" | "settings";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined")
    return Promise.reject(new Error("This browser cannot store data."));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("documents"))
          db.createObjectStore("documents", { keyPath: "id" });
        if (!db.objectStoreNames.contains("customers"))
          db.createObjectStore("customers", { keyPath: "id" });
        if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    // Ask the browser not to clear this data automatically.
    navigator.storage?.persist?.().catch(() => undefined);
  }
  return dbPromise;
}

function tx<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        const req = fn(s);
        let result: T;
        if (req) req.onsuccess = () => (result = req.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

/* documents */
export async function listLocalDocuments(): Promise<DocumentRecord[]> {
  const all = await tx<DocumentRecord[]>(
    "documents",
    "readonly",
    (s) => s.getAll() as IDBRequest<DocumentRecord[]>,
  );
  return (all ?? []).sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""));
}
export async function listDocuments(): Promise<DocumentRecord[]> {
  const [local, remote, quotations] = await Promise.all([
    listLocalDocuments(),
    cloudRows(),
    cloudQuotationRows(),
  ]);
  const remoteIds = new Set([...remote, ...quotations].map((record) => record.id));
  const saved = [
    ...remote.filter((record) => !record.deleted_at),
    ...quotations.filter((record) => !record.deleted_at),
  ].map((record) => ({
    ...(record.data as unknown as DocumentRecord),
    cloud_saved: true,
    pdf_settings: record.pdf_settings as unknown as Settings,
  }));
  return [...local.filter((document) => !remoteIds.has(document.id)), ...saved].sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at),
  );
}
export async function migrateLocalDocuments() {
  const [local, remote, quotations, settings] = await Promise.all([
    listLocalDocuments(),
    cloudRows(),
    cloudQuotationRows(),
    getSettings(),
  ]);
  const documentIds = new Set(remote.map((record) => record.id));
  const quotationIds = new Set(quotations.map((record) => record.id));
  const documentsToCopy = local.filter(
    (document) => document.type !== "quotation" && !documentIds.has(document.id),
  );
  const quotationsToCopy = local.filter(
    (document) => document.type === "quotation" && !quotationIds.has(document.id),
  );
  const [documentsCopied, quotationsCopied] = await Promise.all([
    documentsToCopy.length ? copyLocalDocuments(documentsToCopy, settings) : Promise.resolve(0),
    quotationsToCopy.length ? copyLocalQuotations(quotationsToCopy, settings) : Promise.resolve(0),
  ]);
  return documentsCopied + quotationsCopied;
}
export async function getDocument(id: string): Promise<DocumentRecord | null> {
  const quotation = await cloudQuotation(id);
  if (quotation !== undefined) return quotation;
  const remote = await cloudDocument(id);
  if (remote !== undefined) return remote;
  const d = await tx<DocumentRecord | undefined>(
    "documents",
    "readonly",
    (s) => s.get(id) as IDBRequest<DocumentRecord | undefined>,
  );
  return d ?? null;
}
export async function putDocument(doc: DocumentRecord): Promise<DocumentRecord> {
  const validation = validateDocument(doc);
  if (validation) throw new Error(validation);
  if (!(await currentUser())) {
    throw new Error(
      `Sign in to save ${doc.type === "quotation" ? "quotations" : "invoices and delivery notes"}.`,
    );
  }
  if (doc.type === "quotation") {
    return saveCloudQuotation(doc, doc.pdf_settings ?? (await getSettings()));
  }
  const [local, remote] = await Promise.all([listLocalDocuments(), cloudRows()]);
  const ids = new Set(remote.map((record) => record.id));
  if (local.some((document) => document.type !== "quotation" && !ids.has(document.id))) {
    throw new Error(
      "Copy your existing local invoices and delivery notes from Dashboard Document History before saving. Their numbers must be reserved first.",
    );
  }
  return saveCloudDocument(doc, doc.pdf_settings ?? (await getSettings()));
}
export async function deleteDocument(id: string) {
  const d = await getDocument(id);
  if (d?.cloud_saved) {
    if (d.type === "quotation") return removeCloudQuotation(id);
    return removeCloudDocument(id);
  }
  if (d && d.type !== "quotation")
    throw new Error("Copy this document to Cloud before deleting so its number remains reserved.");
  await tx("documents", "readwrite", (s) => s.delete(id));
}

/* customers */
export async function listCustomers(): Promise<Customer[]> {
  const all = await tx<Customer[]>(
    "customers",
    "readonly",
    (s) => s.getAll() as IDBRequest<Customer[]>,
  );
  return (all ?? []).sort((a, b) => a.company_name.localeCompare(b.company_name));
}
export async function putCustomer(c: Customer): Promise<Customer> {
  const rec = { ...c, updated_at: new Date().toISOString() };
  await tx("customers", "readwrite", (s) => s.put(rec));
  return rec;
}
export async function deleteCustomer(id: string) {
  await tx("customers", "readwrite", (s) => s.delete(id));
}

/* settings */
export async function getSettings(): Promise<Settings> {
  const s = await tx<Settings | undefined>(
    "settings",
    "readonly",
    (st) => st.get("company") as IDBRequest<Settings | undefined>,
  );
  return mergeSettings(s);
}
export function mergeSettings(s: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...(s ?? {}),
    our_trn: s?.our_trn?.trim() ? s.our_trn : DEFAULT_SETTINGS.our_trn,
    document_color:
      s?.document_color === "original" ||
      (s?.document_color && /^#[\da-f]{6}$/i.test(s.document_color))
        ? s.document_color
        : DEFAULT_SETTINGS.document_color,
    numbering: {
      quotation: { ...DEFAULT_SETTINGS.numbering.quotation, ...(s?.numbering?.quotation ?? {}) },
      delivery_note: {
        ...DEFAULT_SETTINGS.numbering.delivery_note,
        ...(s?.numbering?.delivery_note ?? {}),
      },
      tax_invoice: {
        ...DEFAULT_SETTINGS.numbering.tax_invoice,
        ...(s?.numbering?.tax_invoice ?? {}),
      },
    },
  };
}
export async function saveSettings(s: Settings) {
  await tx("settings", "readwrite", (st) => st.put(s, "company"));
}

/* backup */
export interface Backup {
  app: "ain-documents";
  version: 1;
  exported_at: string;
  settings: Settings;
  customers: Customer[];
  documents: DocumentRecord[];
  /** Saved Purchase Orders (added later; older backups do not have it). */
  po_records?: PoRecord[];
}
export async function exportBackup(): Promise<Backup> {
  const [settings, customers, documents, po_records] = await Promise.all([
    getSettings(),
    listCustomers(),
    listDocuments(),
    poRepository.list().catch(() => [] as PoRecord[]),
  ]);
  return {
    app: "ain-documents",
    version: 1,
    exported_at: new Date().toISOString(),
    settings,
    customers,
    documents,
    po_records,
  };
}
export async function importBackup(data: Backup) {
  if (
    data?.app !== "ain-documents" ||
    !Array.isArray(data.documents) ||
    !Array.isArray(data.customers)
  ) {
    throw new Error("This file is not an AIN documents backup.");
  }
  await saveSettings(mergeSettings(data.settings));
  for (const c of data.customers) await tx("customers", "readwrite", (s) => s.put(c));
  for (const d of data.documents) await tx("documents", "readwrite", (s) => s.put(d));
  if (Array.isArray(data.po_records)) await poRepository.merge(data.po_records);
}
