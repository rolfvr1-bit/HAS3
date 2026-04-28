import { useMemo } from "react";
import {
  useListBiomarkerReadings,
  useListVitals,
  useGetLatestBiomarkers,
} from "@workspace/api-client-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceArea,
  CartesianGrid,
} from "recharts";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";

type Point = { t: number; value: number; date: string };

type SeriesBase = {
  key: string;
  group: "Biomarker" | "Vital";
  label: string;
  unit: string;
  points: Point[];
  greenMin?: number | null;
  greenMax?: number | null;
  zone?: "green" | "amber" | "red" | null;
  higherIsBetter?: boolean;
};

const VITAL_META: Record<string, { label: string; higherIsBetter: boolean }> = {
  RHR: { label: "Resting Heart Rate", higherIsBetter: false },
  HRV: { label: "Heart Rate Variability", higherIsBetter: true },
  VO2_MAX: { label: "VO2 Max", higherIsBetter: true },
  WEIGHT: { label: "Body Weight", higherIsBetter: false },
  BODY_FAT_PCT: { label: "Body Fat", higherIsBetter: false },
};

function formatTick(t: number) {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function trendArrow(points: Point[], higherIsBetter: boolean) {
  if (points.length < 2) return { delta: null as number | null, dir: "flat" as const };
  const first = points[0].value;
  const last = points[points.length - 1].value;
  const delta = last - first;
  if (Math.abs(delta) < 1e-9) return { delta: 0, dir: "flat" as const };
  const improving = higherIsBetter ? delta > 0 : delta < 0;
  return { delta, dir: improving ? ("up" as const) : ("down" as const) };
}

function MiniChart({ series }: { series: SeriesBase }) {
  const values = series.points.map((p) => p.value);
  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  const lo = series.greenMin ?? null;
  const hi = series.greenMax ?? null;
  const padded = (dataMax - dataMin) * 0.15 || Math.max(Math.abs(dataMax) * 0.05, 1);
  const yMin = Math.min(dataMin, lo ?? dataMin) - padded;
  const yMax = Math.max(dataMax, hi ?? dataMax) + padded;

  const higherIsBetter = series.higherIsBetter ?? VITAL_META[series.key]?.higherIsBetter ?? false;
  const { delta, dir } = trendArrow(series.points, higherIsBetter);
  const TrendIcon = dir === "up" ? TrendingUp : dir === "down" ? TrendingDown : Minus;
  const trendColor =
    dir === "up" ? "text-success" : dir === "down" ? "text-danger" : "text-muted-foreground";

  const lineColor =
    series.zone === "red"
      ? "hsl(var(--danger))"
      : series.zone === "amber"
      ? "hsl(var(--warning))"
      : "hsl(var(--primary))";

  const latest = series.points[series.points.length - 1];

  return (
    <div className="rounded-lg border border-border/60 bg-card/60 p-4 shadow-sm">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium" title={series.label}>
            {series.label}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {series.group} · {series.points.length} pts
          </div>
        </div>
        <div className="flex flex-col items-end">
          <div className="text-base font-medium tabular-nums leading-none">
            {latest.value}
            <span className="ml-1 text-xs font-normal text-muted-foreground">{series.unit}</span>
          </div>
          {delta != null && (
            <div className={`mt-1 flex items-center gap-1 text-[10px] ${trendColor}`}>
              <TrendIcon className="h-3 w-3" />
              <span className="tabular-nums">
                {delta > 0 ? "+" : ""}
                {Math.abs(delta) >= 100
                  ? delta.toFixed(0)
                  : Math.abs(delta) >= 10
                  ? delta.toFixed(1)
                  : delta.toFixed(2)}
              </span>
            </div>
          )}
        </div>
      </div>
      <div className="h-24 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series.points} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.4} vertical={false} />
            {lo != null && hi != null && hi > lo && (
              <ReferenceArea
                y1={lo}
                y2={hi}
                fill="hsl(var(--success))"
                fillOpacity={0.08}
                stroke="hsl(var(--success))"
                strokeOpacity={0.2}
                strokeDasharray="3 3"
              />
            )}
            <XAxis
              dataKey="t"
              type="number"
              domain={["dataMin", "dataMax"]}
              tickFormatter={formatTick}
              tick={{ fontSize: 10 }}
              minTickGap={16}
              stroke="hsl(var(--muted-foreground))"
            />
            <YAxis
              domain={[yMin, yMax]}
              tick={{ fontSize: 10 }}
              width={32}
              stroke="hsl(var(--muted-foreground))"
            />
            <Tooltip
              contentStyle={{
                background: "hsl(var(--background))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 6,
                fontSize: 12,
              }}
              labelFormatter={(l) => new Date(l as number).toLocaleDateString()}
              formatter={(v: number) => [`${v} ${series.unit}`, series.label]}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke={lineColor}
              strokeWidth={2}
              dot={{ r: 2, fill: lineColor }}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function TrendsSection() {
  const { data: readings, isLoading: loadingR } = useListBiomarkerReadings();
  const { data: vitals, isLoading: loadingV } = useListVitals();
  const { data: latest, isLoading: loadingL } = useGetLatestBiomarkers();

  const series = useMemo<SeriesBase[]>(() => {
    const out: SeriesBase[] = [];

    // --- Biomarkers: group readings by code, keep those with >=2 points ---
    const byCode = new Map<string, typeof readings>();
    for (const r of readings ?? []) {
      const arr = byCode.get(r.code) ?? [];
      arr.push(r);
      byCode.set(r.code, arr);
    }
    const latestByCode = new Map<string, NonNullable<typeof latest>[number]>();
    for (const l of latest ?? []) latestByCode.set(l.code, l);

    for (const [code, rs] of byCode) {
      if (!rs || rs.length < 2) continue;
      const sorted = [...rs].sort(
        (a, b) => new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime(),
      );
      const meta = latestByCode.get(code);
      out.push({
        key: `bm:${code}`,
        group: "Biomarker",
        label: meta?.label ?? code,
        unit: meta?.unit ?? sorted[0].unit,
        points: sorted.map((s) => ({
          t: new Date(s.measuredAt).getTime(),
          value: s.value,
          date: s.measuredAt,
        })),
        greenMin: meta?.greenMin ?? null,
        greenMax: meta?.greenMax ?? null,
        zone: (meta?.zone as "green" | "amber" | "red" | undefined) ?? null,
      });
    }

    // --- Vitals: group by kind, keep those with >=2 points ---
    const byKind = new Map<string, typeof vitals>();
    for (const v of vitals ?? []) {
      const arr = byKind.get(v.kind) ?? [];
      arr.push(v);
      byKind.set(v.kind, arr);
    }
    for (const [kind, vs] of byKind) {
      if (!vs || vs.length < 2) continue;
      const sorted = [...vs].sort(
        (a, b) => new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime(),
      );
      const meta = VITAL_META[kind];
      out.push({
        key: `vt:${kind}`,
        group: "Vital",
        label: meta?.label ?? kind,
        unit: sorted[sorted.length - 1].unit,
        higherIsBetter: meta?.higherIsBetter ?? false,
        points: sorted.map((s) => ({
          t: new Date(s.measuredAt).getTime(),
          value: s.value,
          date: s.measuredAt,
        })),
      });
    }

    // Vitals first, then biomarkers, alphabetically within each group
    out.sort((a, b) => {
      if (a.group !== b.group) return a.group === "Vital" ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
    return out;
  }, [readings, vitals, latest]);

  const isLoading = loadingR || loadingV || loadingL;

  return (
    <Card className="border-border/60 shadow-sm" data-testid="dashboard-trends">
      <CardHeader>
        <CardTitle>Trends</CardTitle>
        <CardDescription>
          Every biomarker and vital with at least two readings, plotted over time. Green band shows
          the optimal reference range where defined.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        ) : series.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            No trends yet — once you have at least two readings for a biomarker or vital, a trend
            chart will appear here.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {series.map((s) => (
              <MiniChart key={s.key} series={s} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
