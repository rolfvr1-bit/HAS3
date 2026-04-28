import { useState } from "react";
import {
  useGetLatestBiomarkers,
  useListBiomarkerCatalog,
  useCreateBiomarkerReading,
  useListBiomarkerReadings,
  useDeleteBiomarkerReading,
  getGetLatestBiomarkersQueryKey,
  getListBiomarkerReadingsQueryKey,
  type BiomarkerCatalogItem,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Search, Download, Trash2, LineChart as LineChartIcon, Info, BookOpen } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";

const addReadingSchema = z.object({
  code: z.string().min(1, "Required"),
  value: z.coerce.number(),
  unit: z.string().min(1, "Required"),
  measuredAt: z.string().min(1, "Required"),
  notes: z.string().optional()
});

type AddReadingFormValues = z.infer<typeof addReadingSchema>;

function ZoneChip({ zone }: { zone: string }) {
  if (zone === "GREEN") return <Badge variant="outline" className="bg-success/10 text-success border-success/30">Optimal</Badge>;
  if (zone === "AMBER") return <Badge variant="outline" className="bg-warning/10 text-warning border-warning/30">Monitor</Badge>;
  if (zone === "RED") return <Badge variant="outline" className="bg-danger/10 text-danger border-danger/30">Action</Badge>;
  return <Badge variant="outline">Unknown</Badge>;
}

function formatRange(min: number | null | undefined, max: number | null | undefined, unit: string): string {
  if (min == null && max == null) return "Not defined";
  if (min != null && max != null) return `${min} - ${max} ${unit}`;
  if (max != null) return `Up to ${max} ${unit}`;
  if (min != null) return `${min}+ ${unit}`;
  return "Not defined";
}

function BiomarkerInfoDialog({
  open,
  onOpenChange,
  entry,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  entry: BiomarkerCatalogItem | undefined;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto" data-testid="dialog-biomarker-info">
        {entry ? (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3 flex-wrap">
                <DialogTitle className="text-2xl font-serif font-medium">{entry.label}</DialogTitle>
                <Badge variant="outline" className="text-xs">{entry.code}</Badge>
                <Badge variant="outline" className="text-xs capitalize">{entry.category}</Badge>
              </div>
              {entry.description && (
                <p className="text-sm text-muted-foreground pt-2 leading-relaxed">{entry.description}</p>
              )}
            </DialogHeader>

            <div className="space-y-5 pt-2">
              {entry.rationale && (
                <section data-testid="info-rationale">
                  <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                    Why it matters for longevity
                  </h4>
                  <p className="text-sm leading-relaxed">{entry.rationale}</p>
                </section>
              )}

              <section>
                <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                  Target zones
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-md border border-success/30 bg-success/5 p-3">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="h-2 w-2 rounded-full bg-success" />
                      <span className="text-xs font-semibold uppercase text-success">Optimal</span>
                    </div>
                    <p className="text-sm font-medium">{formatRange(entry.greenMin, entry.greenMax, entry.unit)}</p>
                  </div>
                  <div className="rounded-md border border-warning/30 bg-warning/5 p-3">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="h-2 w-2 rounded-full bg-warning" />
                      <span className="text-xs font-semibold uppercase text-warning">Monitor</span>
                    </div>
                    <p className="text-sm font-medium">{formatRange(entry.amberMin, entry.amberMax, entry.unit)}</p>
                  </div>
                </div>
              </section>

              {entry.triggerRule && (
                <section>
                  <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                    When to act
                  </h4>
                  <p className="text-sm leading-relaxed">{entry.triggerRule}</p>
                </section>
              )}

              {entry.sources && (
                <section>
                  <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                    Evidence base
                  </h4>
                  <p className="text-xs leading-relaxed text-muted-foreground italic">{entry.sources}</p>
                </section>
              )}

              <p className="text-xs text-muted-foreground border-t border-border/40 pt-3 leading-relaxed">
                Educational reference only. Target ranges are evidence-informed for healthy adults focused on longevity
                and may differ from standard lab "normal" ranges. Always interpret results with a qualified clinician
                who knows your full history.
              </p>
            </div>
          </>
        ) : (
          <DialogHeader>
            <DialogTitle>Biomarker</DialogTitle>
          </DialogHeader>
        )}
      </DialogContent>
    </Dialog>
  );
}

function BiomarkerLibraryDialog({
  open,
  onOpenChange,
  catalog,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  catalog: BiomarkerCatalogItem[] | undefined;
  onSelect: (code: string) => void;
}) {
  const [q, setQ] = useState("");
  const items = (catalog ?? []).filter((c) => {
    const term = q.trim().toLowerCase();
    if (!term) return true;
    return (
      c.label.toLowerCase().includes(term) ||
      c.code.toLowerCase().includes(term) ||
      (c.category ?? "").toLowerCase().includes(term) ||
      (c.description ?? "").toLowerCase().includes(term)
    );
  });
  const grouped = items.reduce<Record<string, BiomarkerCatalogItem[]>>((acc, item) => {
    const key = item.category || "other";
    (acc[key] ||= []).push(item);
    return acc;
  }, {});
  const categories = Object.keys(grouped).sort();

  // Reset search when the dialog closes so reopening starts fresh.
  const handleOpenChange = (v: boolean) => {
    if (!v) setQ("");
    onOpenChange(v);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto" data-testid="dialog-biomarker-library">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-serif font-medium">
            <BookOpen className="h-5 w-5 text-primary" /> Biomarker Library
          </DialogTitle>
          <p className="text-sm text-muted-foreground pt-1">
            Browse every tracked marker. Click any entry to learn what it measures, why it matters, and the
            evidence-informed target zone.
          </p>
        </DialogHeader>
        <div className="relative w-full mt-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search biomarkers, categories, or what they measure"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-9"
            data-testid="library-search"
          />
        </div>
        <div className="space-y-5 pt-2">
          {categories.map((cat) => (
            <section key={cat}>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 capitalize">
                {cat}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {grouped[cat].map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => onSelect(c.code)}
                    className="text-left rounded-md border border-border/60 hover:border-primary/50 hover:bg-muted/30 transition-colors p-3"
                    data-testid={`library-item-${c.code}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-sm">{c.label}</span>
                      <span className="text-[10px] text-muted-foreground font-mono mt-0.5">{c.code}</span>
                    </div>
                    {c.description && (
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2 leading-snug">{c.description}</p>
                    )}
                  </button>
                ))}
              </div>
            </section>
          ))}
          {items.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No biomarkers match your search.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Biomarkers() {
  const [search, setSearch] = useState("");
  const [selectedMarker, setSelectedMarker] = useState<string | null>(null);
  
  const { data: latest, isLoading: loadingLatest } = useGetLatestBiomarkers();
  const { data: catalog, isLoading: loadingCatalog } = useListBiomarkerCatalog();
  const { data: history, isLoading: loadingHistory } = useListBiomarkerReadings({ code: selectedMarker || undefined });
  
  const createReading = useCreateBiomarkerReading();
  const deleteReading = useDeleteBiomarkerReading();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [infoCode, setInfoCode] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const form = useForm<AddReadingFormValues>({
    resolver: zodResolver(addReadingSchema),
    defaultValues: {
      code: "",
      value: 0,
      unit: "",
      measuredAt: new Date().toISOString().split('T')[0],
      notes: ""
    }
  });

  const onSubmit = (data: AddReadingFormValues) => {
    const isoDate = new Date(data.measuredAt).toISOString();
    
    createReading.mutate({
      data: {
        code: data.code,
        value: data.value,
        unit: data.unit,
        measuredAt: isoDate,
        notes: data.notes
      }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetLatestBiomarkersQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListBiomarkerReadingsQueryKey() });
        toast({ title: "Reading added", description: "Biomarker reading logged successfully." });
        setOpen(false);
        form.reset();
      },
      onError: () => {
        toast({ title: "Error", description: "Failed to add reading.", variant: "destructive" });
      }
    });
  };

  const handleDelete = (id: number) => {
    deleteReading.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetLatestBiomarkersQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListBiomarkerReadingsQueryKey() });
        toast({ title: "Deleted", description: "Reading removed successfully." });
      }
    });
  };

  const exportCSV = () => {
    if (!latest) return;
    const headers = ["Code", "Label", "Category", "Value", "Unit", "Measured At", "Zone"];
    const rows = latest.map(b => 
      [b.code, b.label, b.category || "", b.value, b.unit, b.measuredAt, b.zone].map(c => `"${c}"`).join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Biomarkers_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (loadingLatest || loadingCatalog) {
    return <div className="space-y-6"><Skeleton className="h-[400px] w-full" /></div>;
  }

  const filteredBiomarkers = latest?.filter(b => 
    b.label.toLowerCase().includes(search.toLowerCase()) || 
    b.code.toLowerCase().includes(search.toLowerCase()) ||
    (b.category && b.category.toLowerCase().includes(search.toLowerCase()))
  ) || [];

  const activeMarkerDetails = catalog?.find(c => c.code === selectedMarker);
  // Sort history ascending for chart
  const chartData = history ? [...history].sort((a, b) => new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime()) : [];

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-serif font-medium tracking-tight">Biomarkers</h1>
          <p className="text-muted-foreground">Comprehensive blood work and metabolic panel tracking.</p>
        </div>
        
        <div className="flex gap-2 flex-wrap">
          <Button
            variant="outline"
            onClick={() => setLibraryOpen(true)}
            data-testid="btn-biomarker-library"
          >
            <BookOpen className="h-4 w-4 mr-2" /> Library
          </Button>
          <Button variant="outline" onClick={exportCSV}><Download className="h-4 w-4 mr-2" /> Export CSV</Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="shrink-0"><Plus className="h-4 w-4 mr-2" /> Add Reading</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Biomarker Reading</DialogTitle>
              </DialogHeader>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <FormField control={form.control} name="code" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Biomarker</FormLabel>
                      <Select onValueChange={(val) => {
                        field.onChange(val);
                        const cat = catalog?.find(c => c.code === val);
                        if (cat) form.setValue("unit", cat.unit);
                      }} value={field.value}>
                        <FormControl><SelectTrigger><SelectValue placeholder="Select biomarker" /></SelectTrigger></FormControl>
                        <SelectContent>
                          {catalog?.map(c => (
                            <SelectItem key={c.code} value={c.code}>{c.label} ({c.code})</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control} name="value" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Value</FormLabel>
                        <FormControl><Input type="number" step="any" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="unit" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Unit</FormLabel>
                        <FormControl><Input {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                  <FormField control={form.control} name="measuredAt" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Date Measured</FormLabel>
                      <FormControl><Input type="date" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <Button type="submit" className="w-full" disabled={createReading.isPending}>
                    {createReading.isPending ? "Saving..." : "Save Reading"}
                  </Button>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        <div className="xl:col-span-2 space-y-6">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search markers (e.g., ApoB, LDL, Glucose)" 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {filteredBiomarkers.map((b) => (
              <Card
                key={b.code}
                role="button"
                tabIndex={0}
                aria-pressed={selectedMarker === b.code}
                aria-label={`Select ${b.label} to view history`}
                className={`border-border/60 shadow-sm transition-all cursor-pointer hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${selectedMarker === b.code ? 'ring-2 ring-primary border-primary' : ''}`}
                onClick={() => setSelectedMarker(b.code)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedMarker(b.code);
                  }
                }}
              >
                <CardContent className="p-5">
                  <div className="flex justify-between items-start mb-4 gap-2">
                    <div className="min-w-0">
                      <h3 className="font-medium text-base">{b.label}</h3>
                      <p className="text-xs text-muted-foreground">{b.category}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <ZoneChip zone={b.zone} />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-primary"
                        aria-label={`What does ${b.label} measure?`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setInfoCode(b.code);
                        }}
                        data-testid={`btn-info-${b.code}`}
                      >
                        <Info className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-baseline gap-2 mt-4">
                    <span className="text-3xl font-serif font-medium">{b.value}</span>
                    <span className="text-sm text-muted-foreground font-medium">{b.unit}</span>
                  </div>
                  <div className="mt-4 pt-4 border-t border-border/40 flex justify-between text-xs text-muted-foreground">
                    <span>{new Date(b.measuredAt).toLocaleDateString()}</span>
                    {b.priorValue && (
                      <span className="flex items-center gap-1">
                        Prior: {b.priorValue}
                        <span className={b.deltaPct && b.deltaPct < 0 ? "text-success" : b.deltaPct && b.deltaPct > 0 ? "text-danger" : ""}>
                          {b.deltaPct ? `${b.deltaPct > 0 ? '+' : ''}${b.deltaPct.toFixed(1)}%` : ''}
                        </span>
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
            {filteredBiomarkers.length === 0 && (
              <div className="col-span-full py-12 text-center text-muted-foreground">
                No biomarkers found matching your search.
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-1">
          {selectedMarker ? (
            <Card className="border-border/60 shadow-sm sticky top-24">
              <CardHeader className="pb-3 border-b border-border/40 bg-muted/20">
                <CardTitle className="text-lg flex items-center gap-2">
                  <LineChartIcon className="h-5 w-5 text-primary" /> {activeMarkerDetails?.label || selectedMarker}
                </CardTitle>
                <div className="text-sm text-muted-foreground mt-1">
                  History & Trends
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {loadingHistory ? (
                  <div className="p-6"><Skeleton className="h-48 w-full" /></div>
                ) : chartData.length > 0 ? (
                  <>
                    <div className="p-6 h-[250px] border-b border-border/40">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis 
                            dataKey="measuredAt" 
                            tickFormatter={(val) => new Date(val).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                            fontSize={12}
                            tickMargin={10}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis 
                            domain={['auto', 'auto']} 
                            fontSize={12}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(val) => Number(val).toFixed(1)}
                          />
                          <Tooltip 
                            labelFormatter={(val) => new Date(val).toLocaleDateString()}
                            formatter={(value: any) => [`${value} ${chartData[0].unit}`, 'Value']}
                            contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                          />
                          {activeMarkerDetails?.greenMax && (
                            <ReferenceLine y={activeMarkerDetails.greenMax} stroke="#10b981" strokeDasharray="3 3" />
                          )}
                          {activeMarkerDetails?.greenMin && (
                            <ReferenceLine y={activeMarkerDetails.greenMin} stroke="#10b981" strokeDasharray="3 3" />
                          )}
                          <Line 
                            type="monotone" 
                            dataKey="value" 
                            stroke="#0ea5e9" 
                            strokeWidth={3}
                            dot={{ r: 4, fill: "#0ea5e9", strokeWidth: 0 }}
                            activeDot={{ r: 6, fill: "#0ea5e9", strokeWidth: 0 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="max-h-[300px] overflow-y-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/30 sticky top-0">
                          <tr>
                            <th className="text-left font-medium p-3 text-muted-foreground">Date</th>
                            <th className="text-right font-medium p-3 text-muted-foreground">Value</th>
                            <th className="w-12 p-3"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...(history ?? [])].sort((a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime()).map(reading => (
                            <tr key={reading.id} className="border-b border-border/40 last:border-0 hover:bg-muted/10 transition-colors">
                              <td className="p-3">{new Date(reading.measuredAt).toLocaleDateString()}</td>
                              <td className="p-3 text-right font-medium">{reading.value} <span className="text-muted-foreground text-xs font-normal">{reading.unit}</span></td>
                              <td className="p-3 text-right">
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-danger" onClick={() => handleDelete(reading.id)}>
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="p-12 text-center text-muted-foreground">No historical data available.</div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card className="border-border/60 border-dashed shadow-sm">
              <CardContent className="flex flex-col items-center justify-center py-24 text-center">
                <LineChartIcon className="h-12 w-12 text-muted mb-4" />
                <p className="text-muted-foreground">Select a biomarker to view trends and history.</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <BiomarkerInfoDialog
        open={infoCode !== null}
        onOpenChange={(v) => { if (!v) setInfoCode(null); }}
        entry={catalog?.find((c) => c.code === infoCode)}
      />
      <BiomarkerLibraryDialog
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        catalog={catalog}
        onSelect={(code) => {
          setLibraryOpen(false);
          setInfoCode(code);
        }}
      />
    </div>
  );
}
