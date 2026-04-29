import { useState } from "react";
import {
  useListVitals,
  useGetRecoveryStatus,
  useCreateVital,
  useCreateBloodPressure,
  useDeleteVital,
  getListVitalsQueryKey,
  getGetRecoveryStatusQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Trash2,
  Activity,
  Heart,
  Flame,
  Scale,
  Gauge,
  Moon,
  ExternalLink,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const addVitalSchema = z.object({
  kind: z.string().min(1, "Type is required"),
  value: z.coerce.number().min(0, "Invalid value"),
  unit: z.string().min(1, "Required"),
  measuredAt: z.string().min(1, "Required"),
  notes: z.string().optional(),
});

const bpSchema = z.object({
  systolic: z.coerce.number().min(60, "SBP must be >= 60").max(260),
  diastolic: z.coerce.number().min(30, "DBP must be >= 30").max(180),
  measuredAt: z.string().min(1, "Required"),
  notes: z.string().optional(),
});

const sleepSchema = z.object({
  hours: z.coerce.number().min(0).max(16).optional(),
  score: z.coerce.number().min(0).max(100).optional(),
  measuredAt: z.string().min(1, "Required"),
  notes: z.string().optional(),
}).refine((d) => d.hours != null || d.score != null, {
  message: "Enter sleep hours or sleep score",
  path: ["hours"],
});

export default function Vitals() {
  const { data: vitals, isLoading } = useListVitals();
  const { data: recovery } = useGetRecoveryStatus();
  const createVital = useCreateVital();
  const createBp = useCreateBloodPressure();
  const deleteVital = useDeleteVital();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [bpOpen, setBpOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);

  const form = useForm<z.infer<typeof addVitalSchema>>({
    resolver: zodResolver(addVitalSchema),
    defaultValues: {
      kind: "RHR",
      value: 0,
      unit: "bpm",
      measuredAt: new Date().toISOString().split("T")[0],
      notes: "",
    },
  });

  const bpForm = useForm<z.infer<typeof bpSchema>>({
    resolver: zodResolver(bpSchema),
    defaultValues: {
      systolic: 120,
      diastolic: 80,
      measuredAt: new Date().toISOString().split("T")[0],
      notes: "",
    },
  });

  const sleepForm = useForm<z.infer<typeof sleepSchema>>({
    resolver: zodResolver(sleepSchema),
    defaultValues: {
      hours: undefined,
      score: undefined,
      measuredAt: new Date().toISOString().split("T")[0],
      notes: "",
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: getListVitalsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetRecoveryStatusQueryKey() });
  };

  const onSubmit = (data: z.infer<typeof addVitalSchema>) => {
    createVital.mutate(
      {
        data: { ...data, measuredAt: new Date(data.measuredAt).toISOString() },
      },
      {
        onSuccess: () => {
          invalidateAll();
          toast({ title: "Added", description: "Vital recorded." });
          setOpen(false);
          form.reset();
        },
        onError: () =>
          toast({
            title: "Error",
            description: "Failed to log vital.",
            variant: "destructive",
          }),
      },
    );
  };

  const onSubmitBp = async (data: z.infer<typeof bpSchema>) => {
    const measuredAt = new Date(data.measuredAt).toISOString();
    try {
      await createBp.mutateAsync({
        data: {
          systolic: data.systolic,
          diastolic: data.diastolic,
          measuredAt,
          notes: data.notes ?? null,
        },
      });
      invalidateAll();
      toast({
        title: "Blood pressure recorded",
        description: `${data.systolic}/${data.diastolic} mmHg saved.`,
      });
      setBpOpen(false);
      bpForm.reset({
        systolic: 120,
        diastolic: 80,
        measuredAt: new Date().toISOString().split("T")[0],
        notes: "",
      });
    } catch {
      toast({
        title: "Error",
        description: "Could not save blood pressure.",
        variant: "destructive",
      });
    }
  };

  const onSubmitSleep = async (data: z.infer<typeof sleepSchema>) => {
    const measuredAt = new Date(data.measuredAt).toISOString();
    const ops: Promise<unknown>[] = [];
    if (data.hours != null) {
      ops.push(
        createVital.mutateAsync({
          data: {
            kind: "SLEEP_HOURS",
            value: data.hours,
            unit: "h",
            measuredAt,
            notes: data.notes,
          },
        }),
      );
    }
    if (data.score != null) {
      ops.push(
        createVital.mutateAsync({
          data: {
            kind: "SLEEP_SCORE",
            value: data.score,
            unit: "score",
            measuredAt,
            notes: data.notes,
          },
        }),
      );
    }
    try {
      await Promise.all(ops);
      invalidateAll();
      toast({ title: "Sleep recorded" });
      setSleepOpen(false);
      sleepForm.reset({
        hours: undefined,
        score: undefined,
        measuredAt: new Date().toISOString().split("T")[0],
        notes: "",
      });
    } catch {
      toast({
        title: "Error",
        description: "Could not save sleep.",
        variant: "destructive",
      });
    }
  };

  const handleDelete = (id: number) => {
    deleteVital.mutate(
      { id },
      {
        onSuccess: () => {
          invalidateAll();
          toast({ title: "Deleted", description: "Record removed." });
        },
      },
    );
  };

  if (isLoading) return <Skeleton className="h-[400px] w-full" />;

  const byKind = (kind: string) => (vitals?.filter((v) => v.kind === kind) ?? []);
  const RHR = byKind("RHR");
  const HRV = byKind("HRV");
  const VO2 = byKind("VO2_MAX");
  const WEIGHT = byKind("WEIGHT");
  const SBP = byKind("BP_SYS");
  const DBP = byKind("BP_DIA");
  const SLEEP_H = byKind("SLEEP_HOURS");
  const SLEEP_S = byKind("SLEEP_SCORE");

  // Pair SBP/DBP readings by exact measuredAt (within 60s) using the union of
  // both kinds so DBP-only orphans remain visible and deletable.
  const bpRows = (() => {
    type Row = { key: string; ts: number; measuredAt: string; sysId?: number; diaId?: number; sys?: number; dia?: number };
    const rows: Row[] = [];
    const findOrCreate = (ts: number, measuredAt: string): Row => {
      const existing = rows.find((r) => Math.abs(r.ts - ts) < 60_000);
      if (existing) return existing;
      const r: Row = { key: `${ts}`, ts, measuredAt };
      rows.push(r);
      return r;
    };
    for (const s of SBP) {
      const ts = new Date(s.measuredAt).getTime();
      const r = findOrCreate(ts, s.measuredAt);
      r.sysId = s.id;
      r.sys = s.value;
    }
    for (const d of DBP) {
      const ts = new Date(d.measuredAt).getTime();
      const r = findOrCreate(ts, d.measuredAt);
      r.diaId = d.id;
      r.dia = d.value;
    }
    return rows.sort((a, b) => b.ts - a.ts).slice(0, 8);
  })();

  const sleepRows = (() => {
    const map = new Map<string, { id?: number; sId?: number; date: string; hours?: number; score?: number }>();
    for (const r of SLEEP_H) {
      const k = new Date(r.measuredAt).toISOString().split("T")[0];
      const cur = map.get(k) ?? { date: k };
      cur.id = r.id;
      cur.hours = r.value;
      map.set(k, cur);
    }
    for (const r of SLEEP_S) {
      const k = new Date(r.measuredAt).toISOString().split("T")[0];
      const cur = map.get(k) ?? { date: k };
      cur.sId = r.id;
      cur.score = r.value;
      map.set(k, cur);
    }
    return [...map.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  })();

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-serif font-medium tracking-tight">
            Vitals & Recovery
          </h1>
          <p className="text-muted-foreground">
            Daily physiological metrics, blood pressure, and sleep readiness.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild data-testid="garmin-link">
            <a
              href="https://connect.garmin.com/modern/daily-summary/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open my health stats in Garmin Connect (opens in a new tab)"
            >
              <ExternalLink className="h-4 w-4 mr-2" /> Garmin Connect
            </a>
          </Button>
          <Dialog open={bpOpen} onOpenChange={setBpOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" data-testid="log-bp">
                <Gauge className="h-4 w-4 mr-2" /> Log BP
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Log Blood Pressure</DialogTitle>
              </DialogHeader>
              <Form {...bpForm}>
                <form onSubmit={bpForm.handleSubmit(onSubmitBp)} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={bpForm.control}
                      name="systolic"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Systolic (mmHg)</FormLabel>
                          <FormControl>
                            <Input type="number" step="1" data-testid="bp-sys" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={bpForm.control}
                      name="diastolic"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Diastolic (mmHg)</FormLabel>
                          <FormControl>
                            <Input type="number" step="1" data-testid="bp-dia" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={bpForm.control}
                    name="measuredAt"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Date</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={createBp.isPending}
                    data-testid="bp-save"
                  >
                    Save Blood Pressure
                  </Button>
                </form>
              </Form>
            </DialogContent>
          </Dialog>

          <Dialog open={sleepOpen} onOpenChange={setSleepOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" data-testid="log-sleep">
                <Moon className="h-4 w-4 mr-2" /> Log Sleep
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Log Sleep</DialogTitle>
              </DialogHeader>
              <Form {...sleepForm}>
                <form onSubmit={sleepForm.handleSubmit(onSubmitSleep)} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={sleepForm.control}
                      name="hours"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Hours slept</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="0.1"
                              placeholder="e.g. 7.5"
                              {...field}
                              value={field.value ?? ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={sleepForm.control}
                      name="score"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Sleep score (0-100)</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="1"
                              placeholder="e.g. 84"
                              {...field}
                              value={field.value ?? ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={sleepForm.control}
                    name="measuredAt"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Date</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <Button type="submit" className="w-full" disabled={createVital.isPending}>
                    Save Sleep
                  </Button>
                </form>
              </Form>
            </DialogContent>
          </Dialog>

          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button data-testid="log-vital">
                <Plus className="h-4 w-4 mr-2" /> Log Vital
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Log Daily Vital</DialogTitle>
              </DialogHeader>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <FormField
                    control={form.control}
                    name="kind"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Metric</FormLabel>
                        <Select
                          onValueChange={(val) => {
                            field.onChange(val);
                            if (val === "RHR") form.setValue("unit", "bpm");
                            if (val === "HRV") form.setValue("unit", "ms");
                            if (val === "VO2_MAX") form.setValue("unit", "mL/kg/min");
                            if (val === "WEIGHT") form.setValue("unit", "kg");
                            if (val === "BODY_FAT_PCT") form.setValue("unit", "%");
                          }}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="RHR">Resting Heart Rate</SelectItem>
                            <SelectItem value="HRV">Heart Rate Variability</SelectItem>
                            <SelectItem value="VO2_MAX">VO2 Max</SelectItem>
                            <SelectItem value="WEIGHT">Weight</SelectItem>
                            <SelectItem value="BODY_FAT_PCT">Body Fat</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="value"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Value</FormLabel>
                          <FormControl>
                            <Input type="number" step="any" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="unit"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Unit</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name="measuredAt"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Date</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <Button type="submit" className="w-full" disabled={createVital.isPending}>
                    Save Record
                  </Button>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {recovery && (
        <Card className="border-border/60 bg-primary/5 shadow-sm">
          <CardContent className="p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
            <div>
              <div className="text-sm font-medium text-primary mb-1 uppercase tracking-wider">
                Recovery Status
              </div>
              <div className="text-4xl font-serif font-medium text-foreground mb-2">
                {recovery.status}
              </div>
              <p className="text-muted-foreground">{recovery.message}</p>
            </div>
            <div className="flex gap-8">
              <div className="text-center">
                <div className="text-3xl font-light">{recovery.rhr7d || "--"}</div>
                <div className="text-xs text-muted-foreground uppercase tracking-wider mt-1">
                  7d RHR
                </div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-light">{recovery.hrv7d || "--"}</div>
                <div className="text-xs text-muted-foreground uppercase tracking-wider mt-1">
                  7d HRV
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="border-border/60 shadow-sm" data-testid="card-bp">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gauge className="h-5 w-5 text-danger" /> Blood Pressure
            </CardTitle>
          </CardHeader>
          <CardContent>
            {bpRows.length > 0 ? (
              <div className="space-y-2">
                {bpRows.map((r) => (
                  <div
                    key={r.key}
                    className="flex justify-between items-center py-2 border-b border-border/40 last:border-0"
                  >
                    <span className="text-sm">{new Date(r.measuredAt).toLocaleDateString()}</span>
                    <div className="flex items-center gap-3">
                      <span className="font-medium">
                        {r.sys != null ? r.sys : "--"}
                        /
                        {r.dia != null ? r.dia : "--"} mmHg
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => {
                          if (r.sysId) handleDelete(r.sysId);
                          if (r.diaId) handleDelete(r.diaId);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No BP recorded yet.</p>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm" data-testid="card-sleep">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Moon className="h-5 w-5 text-primary" /> Sleep
            </CardTitle>
          </CardHeader>
          <CardContent>
            {sleepRows.length > 0 ? (
              <div className="space-y-2">
                {sleepRows.map((r) => (
                  <div
                    key={r.date}
                    className="flex justify-between items-center py-2 border-b border-border/40 last:border-0"
                  >
                    <span className="text-sm">{new Date(r.date).toLocaleDateString()}</span>
                    <span className="font-medium">
                      {r.hours != null ? `${r.hours} h` : ""}
                      {r.hours != null && r.score != null ? " · " : ""}
                      {r.score != null ? `score ${r.score}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No sleep recorded yet.</p>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Heart className="h-5 w-5 text-danger" /> Resting Heart Rate
            </CardTitle>
          </CardHeader>
          <CardContent>
            {RHR.length > 0 ? (
              <div className="space-y-2">
                {RHR.slice(0, 5).map((v) => (
                  <div
                    key={v.id}
                    className="flex justify-between items-center py-2 border-b border-border/40 last:border-0"
                  >
                    <span className="text-sm">{new Date(v.measuredAt).toLocaleDateString()}</span>
                    <span className="font-medium">
                      {v.value} {v.unit}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No RHR data</p>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-primary" /> Heart Rate Variability
            </CardTitle>
          </CardHeader>
          <CardContent>
            {HRV.length > 0 ? (
              <div className="space-y-2">
                {HRV.slice(0, 5).map((v) => (
                  <div
                    key={v.id}
                    className="flex justify-between items-center py-2 border-b border-border/40 last:border-0"
                  >
                    <span className="text-sm">{new Date(v.measuredAt).toLocaleDateString()}</span>
                    <span className="font-medium">
                      {v.value} {v.unit}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No HRV data</p>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Flame className="h-5 w-5 text-warning" /> VO2 Max
            </CardTitle>
          </CardHeader>
          <CardContent>
            {VO2.length > 0 ? (
              <div className="space-y-2">
                {VO2.slice(0, 5).map((v) => (
                  <div
                    key={v.id}
                    className="flex justify-between items-center py-2 border-b border-border/40 last:border-0"
                  >
                    <span className="text-sm">{new Date(v.measuredAt).toLocaleDateString()}</span>
                    <span className="font-medium">
                      {v.value} {v.unit}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No VO2 Max data</p>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-success" /> Body Weight
            </CardTitle>
          </CardHeader>
          <CardContent>
            {WEIGHT.length > 0 ? (
              <div className="space-y-2">
                {WEIGHT.slice(0, 5).map((v) => (
                  <div
                    key={v.id}
                    className="flex justify-between items-center py-2 border-b border-border/40 last:border-0"
                  >
                    <span className="text-sm">{new Date(v.measuredAt).toLocaleDateString()}</span>
                    <span className="font-medium">
                      {v.value} {v.unit}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No weight data</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
