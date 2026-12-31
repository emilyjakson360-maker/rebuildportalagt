import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;
export function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ])
      .then(([lib, worker]) => {
        lib.GlobalWorkerOptions.workerSrc = (worker as { default: string }).default;
        return lib;
      })
      .catch((error: unknown) => {
        pdfjsPromise = null;
        throw error;
      });
  }
  return pdfjsPromise;
}

/** Renders the real generated PDF (not an HTML imitation) so the preview equals the download. */
export function PdfPreview({
  bytes,
  busy,
  error,
}: {
  bytes: Uint8Array | null;
  busy?: boolean;
  error?: string | null;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pages, setPages] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!bytes) {
      setFallbackUrl(null);
      return;
    }
    const url = URL.createObjectURL(
      new Blob([bytes.slice() as BlobPart], { type: "application/pdf" }),
    );
    setFallbackUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [bytes]);

  useEffect(() => {
    const el = holder.current;
    if (!el || !bytes || width < 50) return;
    let cancelled = false;
    (async () => {
      try {
        const lib = await loadPdfJs();
        const pdf = await lib.getDocument({ data: bytes.slice() }).promise;
        const canvases: HTMLCanvasElement[] = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const base = page.getViewport({ scale: 1 });
          const scale = width / base.width;
          const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
          const vp = page.getViewport({ scale: scale * dpr });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(vp.width);
          canvas.height = Math.floor(vp.height);
          canvas.style.width = `${width}px`;
          canvas.style.height = `${Math.floor(vp.height / dpr)}px`;
          canvas.className = "block bg-card shadow-page";
          await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp })
            .promise;
          if (cancelled) return;
          canvases.push(canvas);
        }
        if (cancelled) return;
        const stack = el.querySelector("[data-pages]");
        if (stack) {
          stack.replaceChildren(...canvases);
        }
        setPages(pdf.numPages);
        setRenderError(null);
        void pdf.cleanup?.();
      } catch (e) {
        if (!cancelled) setRenderError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bytes, width]);

  const err = error || renderError;
  return (
    <div ref={holder} className="relative w-full">
      {(busy || (!bytes && !err)) && (
        <div className="absolute right-2 top-2 z-10 flex items-center gap-1.5 rounded-full bg-card/90 px-2.5 py-1 text-xs text-muted-foreground shadow-sm">
          <Loader2 className="h-3 w-3 animate-spin" /> Updating preview
        </div>
      )}
      {err && !fallbackUrl && (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          Preview failed: {err}
        </p>
      )}
      <div
        data-pages
        className="flex flex-col gap-4"
        aria-label={pages ? `Document preview, ${pages} page(s)` : "Document preview"}
      />
      {err && fallbackUrl && (
        <div className="mt-3 space-y-2">
          <p role="status" className="text-xs text-muted-foreground">
            The canvas preview could not render ({err}); showing the generated PDF in the browser
            viewer.
          </p>
          <iframe
            src={fallbackUrl}
            title="Generated PDF preview"
            className="aspect-[595/1000] w-full border-0 bg-card shadow-page"
          />
        </div>
      )}
      {!bytes && !err && (
        <div className="aspect-[595/842] w-full animate-pulse rounded-sm bg-muted" />
      )}
    </div>
  );
}
