import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudUpload, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DocumentActions } from "./DocumentActions";
import { useAccount } from "./AccountControls";
import { cloudHistory, publicDocumentHistory } from "@/lib/cloud-documents";
import { listLocalDocuments, migrateLocalDocuments } from "@/lib/store";
import { formatDate, formatMoney } from "@/lib/calc";
import { filterHistory } from "@/lib/document-history";

export function DocumentHistory() {
  const account = useAccount();
  const queryClient = useQueryClient();
  const privateQuery = useQuery({
    queryKey: ["cloud-history", account.user?.id],
    queryFn: cloudHistory,
    enabled: !!account.user,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const publicQuery = useQuery({
    queryKey: ["public-document-history"],
    queryFn: publicDocumentHistory,
    enabled: !account.loading && !account.user,
    refetchOnWindowFocus: true,
  });
  const localQuery = useQuery({
    queryKey: ["local-document-history"],
    queryFn: listLocalDocuments,
  });
  const [type, setType] = useState<"tax_invoice" | "delivery_note">("tax_invoice");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [order, setOrder] = useState("newest");
  const [copying, setCopying] = useState(false);
  const rows = useMemo(
    () => filterHistory(privateQuery.data ?? [], { type, search, from, to, order }),
    [privateQuery.data, type, search, from, to, order],
  );
  const publicRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (publicQuery.data ?? [])
      .filter(
        (document) =>
          document.document_type === type &&
          (!query ||
            [
              document.serial_number,
              document.document_date,
              formatDate(document.document_date),
            ].some((value) => value.toLowerCase().includes(query))) &&
          (!from || document.document_date >= from) &&
          (!to || document.document_date <= to),
      )
      .sort(
        (a, b) =>
          (order === "oldest" ? 1 : -1) *
          (a.document_date.localeCompare(b.document_date) ||
            a.serial_number.localeCompare(b.serial_number)),
      );
  }, [publicQuery.data, type, search, from, to, order]);
  const hasLocal = localQuery.data?.some((document) => document.type !== "quotation");
  const activeQuery = account.user ? privateQuery : publicQuery;

  async function copyLocalDocuments() {
    if (!account.user) {
      account.openSignIn();
      return;
    }
    setCopying(true);
    try {
      const count = await migrateLocalDocuments();
      toast.success(
        count
          ? `${count} local documents copied. Original local data was kept.`
          : "Local documents are already copied.",
      );
      await queryClient.invalidateQueries({ queryKey: ["cloud-history"] });
      await queryClient.invalidateQueries({ queryKey: ["documents"] });
      await queryClient.invalidateQueries({ queryKey: ["next-cloud-number"] });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Copy failed. Your local data is unchanged.",
      );
    } finally {
      setCopying(false);
    }
  }

  return (
    <section className="space-y-4" aria-label="Document History">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-primary">Document History</h2>
        <div className="flex gap-2">
          {hasLocal && (
            <Button
              size="sm"
              variant="outline"
              disabled={copying}
              onClick={() => void copyLocalDocuments()}
            >
              <CloudUpload className="h-4 w-4" />
              {copying ? "Copying…" : "Copy local documents"}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            title="Refresh history"
            aria-label="Refresh history"
            disabled={account.loading || activeQuery.isFetching}
            onClick={() => activeQuery.refetch()}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <Tabs value={type} onValueChange={(value) => setType(value as typeof type)}>
        <TabsList>
          <TabsTrigger value="tax_invoice">All Invoices</TabsTrigger>
          <TabsTrigger value="delivery_note">All Delivery Notes</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          aria-label="Search document history"
          placeholder={account.user ? "Serial, customer or date" : "Serial or date"}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Input
          type="date"
          aria-label="History from date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
        <Input
          type="date"
          aria-label="History to date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
        />
        <select
          aria-label="History sort order"
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={order}
          onChange={(event) => setOrder(event.target.value)}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>
      {!account.user ? (
        account.loading || publicQuery.isLoading ? (
          <p className="py-6 text-sm text-muted-foreground">Loading documents…</p>
        ) : publicQuery.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {publicQuery.error.message}{" "}
            <Button variant="link" onClick={() => publicQuery.refetch()}>
              Try again
            </Button>
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border bg-card shadow-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Serial Number</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {publicRows.map((document) => (
                  <TableRow key={`${document.document_type}-${document.serial_number}`}>
                    <TableCell className="font-mono text-xs">{document.serial_number}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(document.document_date)}
                    </TableCell>
                  </TableRow>
                ))}
                {!publicRows.length && (
                  <TableRow>
                    <TableCell colSpan={2} className="py-8 text-center text-muted-foreground">
                      No matching documents.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )
      ) : privateQuery.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {privateQuery.error.message}{" "}
          <Button variant="link" onClick={() => privateQuery.refetch()}>
            Try again
          </Button>
        </p>
      ) : privateQuery.isLoading ? (
        <p className="py-6 text-sm text-muted-foreground">Loading documents…</p>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Serial Number</TableHead>
                <TableHead>Customer Name</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Total (AED)</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((document) => (
                <TableRow key={document.id}>
                  <TableCell className="whitespace-nowrap font-mono text-xs">
                    {document.number}
                  </TableCell>
                  <TableCell>{document.customer.company_name}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(document.date)}</TableCell>
                  <TableCell className="text-right tabular">
                    {document.type === "delivery_note" ? "—" : formatMoney(document.totals.total)}
                  </TableCell>
                  <TableCell>
                    <DocumentActions doc={document} />
                  </TableCell>
                </TableRow>
              ))}
              {!rows.length && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                    No matching documents.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
