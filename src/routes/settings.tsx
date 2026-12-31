import { PageHeader } from "@/components/app/PageHeader";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/app/fields";
import { useSaveSettings, useSettings } from "@/lib/queries";
import { exportBackup, importBackup } from "@/lib/store";
import { DOC_LABEL, DOC_TYPES, type Settings } from "@/lib/types";
import { Download, Eye } from "lucide-react";

export const Route = createFileRoute("/settings")({
  ssr: false,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Company Settings — AIN General Trading LLC" },
      { name: "description", content: "Bank details, TRN, numbering formats and backups." },
      { property: "og:title", content: "Company Settings — AIN General Trading LLC" },
      { property: "og:description", content: "Company settings and backups." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { data } = useSettings();
  const save = useSaveSettings();
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    if (data) setS(data);
  }, [data]);
  if (!s) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  const set = (k: keyof Settings, v: string) => setS({ ...s, [k]: v });
  const companyDocuments = [
    {
      title: "Business License",
      fileName: "Business_License_-_NB_179032830881.pdf",
      href: "/company-documents/business-license.pdf",
    },
    {
      title: "VAT Registration Certificate",
      fileName: "VAT  Registration Certificate.pdf",
      href: "/company-documents/vat-registration-certificate.pdf",
    },
  ];
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-3 py-6 sm:px-6">
      <PageHeader
        eyebrow="Manage"
        title="Company Settings"
        description="Details printed on your documents, numbering, and backups."
      />
      <div className="grid gap-3 rounded-xl border bg-card p-4 shadow-card sm:grid-cols-2">
        <Field label="Supplier name (tax invoice)" htmlFor="set-supplier_name">
          <Input
            id="set-supplier_name"
            value={s.supplier_name}
            onChange={(e) => set("supplier_name", e.target.value)}
          />
        </Field>
        <Field label="Supplier address (tax invoice)" htmlFor="set-supplier_address">
          <Input
            id="set-supplier_address"
            value={s.supplier_address}
            onChange={(e) => set("supplier_address", e.target.value)}
          />
        </Field>
        <Field label="Our TRN" htmlFor="set-our_trn">
          <Input
            id="set-our_trn"
            value={s.our_trn}
            onChange={(e) => set("our_trn", e.target.value)}
          />
        </Field>
        <Field label="Bank account name" htmlFor="set-bank_account_name">
          <Input
            id="set-bank_account_name"
            value={s.bank_account_name}
            onChange={(e) => set("bank_account_name", e.target.value)}
          />
        </Field>
        <Field label="Bank name" htmlFor="set-bank_name">
          <Input
            id="set-bank_name"
            value={s.bank_name}
            onChange={(e) => set("bank_name", e.target.value)}
          />
        </Field>
        <Field label="IBAN" htmlFor="set-iban">
          <Input id="set-iban" value={s.iban} onChange={(e) => set("iban", e.target.value)} />
        </Field>
        {DOC_TYPES.filter((t) => t === "quotation").map((t) => (
          <Field
            key={t}
            label={`${DOC_LABEL[t]} number format / next number`}
            hint="Use {SEQ}, {YYYY}, {YY}, {MM}"
          >
            <div className="flex gap-2">
              <Input
                value={s.numbering[t].format}
                onChange={(e) =>
                  setS({
                    ...s,
                    numbering: {
                      ...s.numbering,
                      [t]: { ...s.numbering[t], format: e.target.value },
                    },
                  })
                }
              />
              <Input
                className="w-24"
                type="number"
                value={s.numbering[t].next}
                onChange={(e) =>
                  setS({
                    ...s,
                    numbering: {
                      ...s.numbering,
                      [t]: { ...s.numbering[t], next: Number(e.target.value) || 1 },
                    },
                  })
                }
              />
            </div>
          </Field>
        ))}
      </div>
      <Button
        onClick={async () => {
          await save.mutateAsync(s);
          toast.success("Settings saved.");
        }}
      >
        Save settings
      </Button>
      <div className="space-y-2 rounded-xl border bg-card p-4 shadow-card">
        <p className="text-sm text-muted-foreground">
          Quotations, invoices and delivery notes are saved to Cloud when signed in. Customers,
          purchase orders and company settings stay in this browser. Download a backup regularly.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              const b = await exportBackup();
              const a = document.createElement("a");
              a.href = URL.createObjectURL(
                new Blob([JSON.stringify(b)], { type: "application/json" }),
              );
              a.download = `ain-backup-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
            }}
          >
            Download backup
          </Button>
          <label className="inline-flex cursor-pointer items-center rounded-md border px-3 text-sm">
            Restore backup
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  await importBackup(JSON.parse(await f.text()));
                  toast.success("Backup restored.");
                  location.reload();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Restore failed");
                }
              }}
            />
          </label>
        </div>
      </div>
      <section
        className="overflow-hidden rounded-xl border bg-card shadow-card"
        aria-labelledby="company-documents-heading"
      >
        <h2
          id="company-documents-heading"
          className="border-b px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-primary"
        >
          <span
            className="mr-2 inline-block h-4 w-1 align-middle rounded-full bg-brand"
            aria-hidden
          />
          Company Documents
        </h2>
        <div className="grid gap-3 p-3 sm:grid-cols-2">
          {companyDocuments.map((doc) => (
            <article key={doc.href} className="overflow-hidden rounded-lg border bg-background">
              <div className="flex min-h-28 flex-col justify-between gap-3 bg-muted/50 p-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-medium">{doc.title}</h3>
                  <p className="mt-1 truncate text-xs text-muted-foreground">{doc.fileName}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <a href={doc.href} target="_blank" rel="noopener noreferrer">
                      <Eye /> View PDF
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="brand">
                    <a href={doc.href} download={doc.fileName}>
                      <Download /> Download PDF
                    </a>
                  </Button>
                </div>
              </div>
              <iframe
                src={`${doc.href}#view=FitH`}
                title={`${doc.title} PDF preview`}
                className="h-64 w-full border-t bg-white"
                loading="lazy"
              />
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
