import { useNavigate } from "@tanstack/react-router";
import {
  ChevronRight,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  FileText,
  LoaderCircle,
  Moon,
  Receipt,
  Search,
  Sun,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { AccountControls } from "@/components/app/AccountControls";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { formatDate, formatMoney } from "@/lib/calc";
import { DOC_LABEL, type DocumentRecord } from "@/lib/types";
import { useDocuments } from "@/lib/queries";
import { useProfitLossRecords } from "@/lib/profit-loss-queries";

const weatherSchema = z.object({
  current: z.object({
    temperature_2m: z.number(),
    weather_code: z.number(),
  }),
});

function documentSearchText(document: DocumentRecord) {
  return [
    document.number,
    DOC_LABEL[document.type],
    document.customer.company_name,
    document.customer.contact_person,
    document.customer.email,
    document.reference,
    document.quotation_ref,
    document.project_id,
    document.due_date,
    document.po_label,
    document.notes,
    ...document.items.flatMap((item) => [item.description, item.details]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
}

function documentIcon(type: DocumentRecord["type"]) {
  if (type === "quotation") return FileText;
  if (type === "delivery_note") return Truck;
  return Receipt;
}

function GlobalSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const shouldSearch = open && normalizedQuery.length >= 2;
  const {
    data: documents = [],
    isLoading: documentsLoading,
    isError: documentsError,
    error: documentError,
  } = useDocuments(shouldSearch);
  const {
    data: profitLossRecords = [],
    isLoading: profitLossLoading,
    isError: profitLossError,
    error: profitLossErrorValue,
  } = useProfitLossRecords(shouldSearch);

  const matches = useMemo(() => {
    if (normalizedQuery.length < 2) {
      return { documents: [], profitLossRecords: [] };
    }

    return {
      documents: documents
        .filter((document) => documentSearchText(document).includes(normalizedQuery))
        .slice(0, 6),
      profitLossRecords: profitLossRecords
        .filter((record) =>
          [record.invoice_number, record.customer_name, record.po_number]
            .join(" ")
            .toLocaleLowerCase()
            .includes(normalizedQuery),
        )
        .slice(0, 5),
    };
  }, [documents, normalizedQuery, profitLossRecords]);

  const closeSearch = () => {
    onOpenChange(false);
    setQuery("");
  };

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(true);
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [onOpenChange]);

  function selectDocument(document: DocumentRecord) {
    closeSearch();
    void navigate({ to: "/documents/$id", params: { id: document.id } });
  }

  function selectProfitLossRecord(invoiceNumber: string, invoiceDate: string) {
    closeSearch();
    void navigate({
      to: "/profitloss",
      search: { month: invoiceDate.slice(0, 7), q: invoiceNumber },
    });
  }

  const isSearching = documentsLoading || profitLossLoading;
  const hasSearchError = documentsError || profitLossError;
  const hasMatches = matches.documents.length > 0 || matches.profitLossRecords.length > 0;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => onOpenChange(true)}
        className="h-10 w-full justify-start gap-2 border-white/15 bg-white/5 px-3 text-white/70 shadow-inner hover:border-white/25 hover:bg-white/10 hover:text-white"
        aria-label="Search invoices, quotations, delivery notes, and Profit & Loss records"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">Search documents and records…</span>
        <kbd className="hidden rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/75 sm:inline">
          Ctrl K
        </kbd>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={(nextOpen) => {
          onOpenChange(nextOpen);
          if (!nextOpen) setQuery("");
        }}
      >
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder="Search invoice number, customer, or quotation…"
        />
        <CommandList>
          {normalizedQuery.length < 2 ? (
            <CommandEmpty>Type at least 2 characters to search your workspace.</CommandEmpty>
          ) : isSearching ? (
            <CommandEmpty>Searching documents and records…</CommandEmpty>
          ) : hasSearchError ? (
            <div role="alert" className="px-4 py-5 text-sm text-destructive">
              {documentError instanceof Error
                ? documentError.message
                : profitLossErrorValue instanceof Error
                  ? profitLossErrorValue.message
                  : "Workspace search could not be completed."}
            </div>
          ) : !hasMatches ? (
            <CommandEmpty>No matching documents or records.</CommandEmpty>
          ) : (
            <>
              {matches.documents.length > 0 && (
                <CommandGroup heading="Documents">
                  {matches.documents.map((document) => {
                    const Icon = documentIcon(document.type);
                    return (
                      <CommandItem
                        key={`document-${document.id}`}
                        value={`document ${document.number} ${documentSearchText(document)}`}
                        onSelect={() => selectDocument(document)}
                        className="gap-3 px-3 py-2.5"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{document.number}</span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {DOC_LABEL[document.type]} ·{" "}
                            {document.customer.company_name || "No customer"} ·{" "}
                            {formatDate(document.date)}
                          </span>
                        </span>
                        {document.type !== "delivery_note" && (
                          <span className="shrink-0 text-xs font-medium tabular">
                            AED {formatMoney(document.totals?.total ?? 0)}
                          </span>
                        )}
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}
              {matches.profitLossRecords.length > 0 && (
                <CommandGroup heading="Profit & Loss invoices">
                  {matches.profitLossRecords.map((record) => (
                    <CommandItem
                      key={`profit-loss-${record.id}`}
                      value={`profit loss invoice ${record.invoice_number} ${record.customer_name} ${record.po_number}`}
                      onSelect={() =>
                        selectProfitLossRecord(record.invoice_number, record.invoice_date)
                      }
                      className="gap-3 px-3 py-2.5"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
                        <Receipt className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{record.invoice_number}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          P&amp;L invoice · {record.customer_name} ·{" "}
                          {formatDate(record.invoice_date)}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-medium tabular">
                        AED {formatMoney(record.invoice_amount)}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}

type Theme = "light" | "dark";

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const saved = window.localStorage.getItem("ain-theme");
    const next: Theme =
      saved === "light" || saved === "dark"
        ? saved
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
  }, []);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    window.localStorage.setItem("ain-theme", next);
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      className="shrink-0 rounded-xl text-white hover:bg-white/10 hover:text-white focus-visible:ring-brand"
    >
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

function ClockDisplay() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const updateTime = () => setNow(new Date());
    updateTime();
    const timer = window.setInterval(updateTime, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!now) return <div className="hidden h-9 w-28 xl:block" aria-hidden />;

  return (
    <div className="hidden min-w-24 flex-col items-end rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 leading-tight xl:flex">
      <time dateTime={now.toISOString()} className="text-sm font-semibold tabular text-white">
        {new Intl.DateTimeFormat("en-AE", { hour: "numeric", minute: "2-digit" }).format(now)}
      </time>
      <span className="mt-0.5 text-[10px] text-white/60">
        {new Intl.DateTimeFormat("en-AE", {
          weekday: "short",
          day: "numeric",
          month: "short",
        }).format(now)}
      </span>
    </div>
  );
}

function weatherDetails(code: number): { label: string; icon: LucideIcon } {
  if (code === 0) return { label: "Clear sky", icon: Sun };
  if (code === 1 || code === 2) return { label: "Partly cloudy", icon: CloudSun };
  if (code === 3) return { label: "Overcast", icon: Cloud };
  if (code === 45 || code === 48) return { label: "Fog", icon: CloudFog };
  if ([51, 53, 55, 56, 57].includes(code)) return { label: "Drizzle", icon: CloudDrizzle };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    return { label: "Rain", icon: CloudRain };
  }
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: "Snow", icon: CloudSnow };
  if ([95, 96, 99].includes(code)) return { label: "Thunderstorm", icon: CloudLightning };
  return { label: "Current weather", icon: CloudSun };
}

function WeatherButton() {
  const [weather, setWeather] = useState<{ temperature: number; code: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadWeather() {
    setError(null);
    if (!navigator.geolocation) {
      setError("This browser does not support location for local weather.");
      return;
    }

    setBusy(true);
    try {
      const coordinates = await new Promise<GeolocationCoordinates>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (position) => resolve(position.coords),
          (positionError) => {
            reject(
              new Error(
                positionError.code === 1
                  ? "Allow location access to view your local weather."
                  : "Your location could not be determined. Try again.",
              ),
            );
          },
          { enableHighAccuracy: false, maximumAge: 600_000, timeout: 12_000 },
        );
      });

      const endpoint = new URL("https://api.open-meteo.com/v1/forecast");
      endpoint.searchParams.set("latitude", String(coordinates.latitude));
      endpoint.searchParams.set("longitude", String(coordinates.longitude));
      endpoint.searchParams.set("current", "temperature_2m,weather_code");
      endpoint.searchParams.set("temperature_unit", "celsius");
      endpoint.searchParams.set("timezone", "auto");

      const response = await fetch(endpoint);
      if (!response.ok) throw new Error("Weather service is unavailable. Try again later.");
      const parsed = weatherSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error("Weather service returned an unexpected response.");

      setWeather({
        temperature: parsed.data.current.temperature_2m,
        code: parsed.data.current.weather_code,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Local weather could not be loaded.");
    } finally {
      setBusy(false);
    }
  }

  const details = weather ? weatherDetails(weather.code) : null;
  const WeatherIcon = busy ? LoaderCircle : (details?.icon ?? CloudSun);
  const label = error
    ? "Weather unavailable"
    : weather && details
      ? `${Math.round(weather.temperature)}°C`
      : "Weather";

  return (
    <Button
      type="button"
      variant="hero-outline"
      size="sm"
      onClick={() => void loadWeather()}
      disabled={busy}
      title={
        error ??
        (weather
          ? `${details?.label} · refresh local weather`
          : "Use your location for local weather")
      }
      aria-label={
        error ??
        (weather
          ? `${details?.label}, ${Math.round(weather.temperature)} degrees Celsius`
          : "Get local weather using your location")
      }
      className="hidden h-9 shrink-0 gap-1.5 rounded-xl border-white/15 bg-white/5 px-3 text-white hover:bg-white/10 hover:text-white xl:inline-flex"
    >
      <WeatherIcon className={`h-4 w-4 ${busy ? "animate-spin" : weather ? "text-chart-4" : ""}`} />
      <span className="text-xs tabular">{label}</span>
    </Button>
  );
}

export function AppTopBar({
  searchOpen,
  onSearchOpenChange,
}: {
  searchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-white/10 bg-gradient-to-r from-[#101d3c] via-[#172b50] to-[#1d3762] px-3 text-white shadow-[0_8px_24px_rgba(2,6,23,0.18)] print:hidden sm:h-16 sm:gap-3 sm:px-4">
      <SidebarTrigger className="h-9 w-9 shrink-0 rounded-xl text-white hover:bg-white/10 hover:text-white focus-visible:ring-brand" />
      <div className="min-w-0 max-w-xl flex-1">
        <GlobalSearch open={searchOpen} onOpenChange={onSearchOpenChange} />
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <ClockDisplay />
        <WeatherButton />
        <ThemeToggle />
      </div>
      <AccountControls />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-brand-gradient opacity-90"
      />
    </header>
  );
}
