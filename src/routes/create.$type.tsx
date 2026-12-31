import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { DocumentEditor } from "@/components/app/DocumentEditor";
import { useSettings } from "@/lib/queries";
import { getDocument } from "@/lib/store";
import { blankDocument } from "@/lib/defaults";
import { deriveDocument } from "@/lib/derive";
import { nextCloudNumber, nextCloudQuotationNumber } from "@/lib/cloud-documents";
import { DOC_LABEL, typeFromSlug } from "@/lib/types";
import { StatementOfAccountEditor } from "@/components/app/StatementOfAccountEditor";

const SOA_SLUG = "statement-of-account";

export const Route = createFileRoute("/create/$type")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { from: string | undefined } => ({
    from: typeof s["from"] === "string" && s["from"] ? (s["from"] as string) : undefined,
  }),
  beforeLoad: ({ params }) => {
    if (!typeFromSlug(params.type) && params.type !== SOA_SLUG) throw notFound();
  },
  head: ({ params }) => {
    const t = typeFromSlug(params.type);
    const label = params.type === SOA_SLUG ? "Statement of Account" : t ? DOC_LABEL[t] : "Document";
    return {
      meta: [
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        { title: `Create ${label} — AIN General Trading LLC` },
        {
          name: "description",
          content: `Create a new ${label.toLowerCase()} on the AIN General Trading LLC letterhead.`,
        },
        { property: "og:title", content: `Create ${label} — AIN General Trading LLC` },
        {
          property: "og:description",
          content: `New ${label.toLowerCase()} with live PDF preview.`,
        },
      ],
    };
  },
  component: CreatePage,
});

function CreatePage() {
  const { type: slug } = Route.useParams();
  const { from } = Route.useSearch();
  const type = typeFromSlug(slug);
  const { data: settings } = useSettings();
  const isSoa = slug === SOA_SLUG;
  const source = useQuery({
    queryKey: ["document", from],
    queryFn: () => (from ? getDocument(from) : null),
    enabled: !!from && !!type,
  });

  const numbering = type && settings ? settings.numbering[type] : undefined;
  const next = useQuery({
    queryKey: ["next-cloud-number", type, numbering?.format, numbering?.next, numbering?.pad],
    queryFn: () => {
      if (!type || !settings) return Promise.resolve(null);
      return type === "quotation" ? nextCloudQuotationNumber(settings) : nextCloudNumber(type);
    },
    enabled: !!type && !!settings,
  });
  if (isSoa) return <StatementOfAccountEditor draftId={from} />;
  if (!type) return <div>Document type not found.</div>;
  if (!settings || next.isLoading || (from && source.isLoading))
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  if (from && !source.data)
    return (
      <div className="p-6 text-sm">
        The document to copy was not found.{" "}
        <Link to="/documents" className="text-primary underline">
          Back to documents
        </Link>
      </div>
    );

  const initial =
    from && source.data
      ? deriveDocument(source.data, type, settings)
      : blankDocument(type, settings);
  if (next.data) initial.number = next.data;
  return (
    <DocumentEditor
      key={`${type}-${from ?? "new"}`}
      initial={initial}
      settings={settings}
      isNew
      autoNumber={initial.number}
    />
  );
}
