import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { AlertCircle, Braces, Check, Copy, Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { importDocumentJson, jsonTemplateText } from "@/lib/json-import";
import { DOC_LABEL, DOC_SLUG, type DocumentRecord } from "@/lib/types";

export function JsonImportDialog({
  doc,
  onImport,
}: {
  doc: DocumentRecord;
  onImport: (next: DocumentRecord) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const label = DOC_LABEL[doc.type];
  // Built when the dialog opens so the template matches the current document type.
  const template = useMemo(() => (open ? jsonTemplateText(doc.type, doc) : ""), [open, doc.type]); // eslint-disable-line react-hooks/exhaustive-deps

  function downloadTemplate() {
    const blob = new Blob([template], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${DOC_SLUG[doc.type]}-template.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  async function loadJsonFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      setText(await file.text());
      setErrors([]);
      toast.success(`${file.name} loaded. Select Import & Fill Form to apply it.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not read the JSON file.");
    } finally {
      input.value = "";
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(template);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      toast.success(`${label} template copied.`);
    } catch {
      toast.error("Could not copy — select the template text and copy it manually.");
    }
  }

  function submit() {
    const res = importDocumentJson(text, doc);
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    onImport(res.doc);
    setErrors([]);
    setText("");
    setOpen(false);
    toast.success(
      `${label} form filled from JSON.`,
      res.warnings.length ? { description: res.warnings.join(" ") } : undefined,
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setErrors([]);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Braces className="h-4 w-4" /> Import Data
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import {label} data</DialogTitle>
          <DialogDescription>
            Download the template, fill in the {label} details, then load the completed JSON file or
            paste its contents below.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={importInput}
          type="file"
          accept=".json,application/json"
          aria-label={`Load ${label} JSON file`}
          className="sr-only"
          onChange={loadJsonFile}
        />

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="json-template" className="text-xs font-medium text-muted-foreground">
              {label} JSON template
            </Label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={downloadTemplate}>
                <Download className="h-4 w-4" /> Download Template
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={copy}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copy
                Template
              </Button>
            </div>
          </div>
          <Textarea
            id="json-template"
            readOnly
            value={template}
            rows={9}
            className="bg-surface font-mono text-xs"
          />
          <p className="text-[11px] text-muted-foreground">
            Empty fields keep what is already in the form. Totals and VAT are calculated
            automatically. Dates use the form 2026-11-16.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="json-paste" className="text-xs font-medium text-muted-foreground">
              Completed JSON
            </Label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => importInput.current?.click()}
            >
              <Upload className="h-4 w-4" /> Load JSON File
            </Button>
          </div>
          <Textarea
            id="json-paste"
            rows={9}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (errors.length) setErrors([]);
            }}
            placeholder='{ "type": "…", "customer": { … }, "items": [ … ] }'
            className="font-mono text-xs"
          />
        </div>

        {errors.length > 0 && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Please fix the JSON</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-0.5 pl-4">
                {errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit}>Import &amp; Fill Form</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
