import { createFileRoute } from "@tanstack/react-router";
import { PdfExtractor } from "@/components/app/PdfExtractor";
import { DEFAULT_SETTINGS } from "@/lib/defaults";
import { useSettings } from "@/lib/queries";

export const Route = createFileRoute("/pdf-extractor")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "PDF to JSON Extractor — AIN General Trading LLC" },
      {
        name: "description",
        content: "Extract PDF text locally in your browser.",
      },
    ],
  }),
  component: PdfExtractorRoute,
});

function PdfExtractorRoute() {
  const { data: settings = DEFAULT_SETTINGS } = useSettings();
  return <PdfExtractor settings={settings} />;
}
