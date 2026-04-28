import { useGetStrokeRisk, useGetBiologicalAge, useGetVo2Target } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Activity, ShieldAlert, Target, TrendingDown, Clock, HeartPulse } from "lucide-react";
import { Progress } from "@/components/ui/progress";

export default function Risk() {
  const { data: strokeRisk, isLoading: loadingStroke } = useGetStrokeRisk();
  const { data: bioAge, isLoading: loadingBio } = useGetBiologicalAge();
  const { data: vo2Target, isLoading: loadingVo2 } = useGetVo2Target();

  if (loadingStroke || loadingBio || loadingVo2) {
    return <div className="space-y-6"><Skeleton className="h-[600px] w-full" /></div>;
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-serif font-medium tracking-tight">Risk Models</h1>
        <p className="text-muted-foreground">Advanced cardiovascular and biological age models.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        
        {/* Stroke Risk */}
        <Card className="border-border/60 shadow-sm flex flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-danger" /> 10-Year Stroke Risk
            </CardTitle>
            <CardDescription>{strokeRisk?.model || 'Cardiovascular Risk Model'}</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col gap-6">
            <div className="flex items-baseline gap-2">
              <span className="text-5xl font-serif font-medium text-danger">
                {strokeRisk?.tenYearPct?.toFixed(1) || '--'}%
              </span>
              <span className="text-muted-foreground">probability</span>
            </div>
            
            <div className="space-y-4 flex-1">
              <div>
                <h4 className="text-sm font-medium uppercase tracking-wider text-muted-foreground mb-3">Key Drivers</h4>
                <div className="space-y-3">
                  {strokeRisk?.drivers?.map((driver, i) => (
                    <div key={i}>
                      <div className="flex justify-between text-sm mb-1">
                        <span>{driver.label} ({driver.value})</span>
                        <span className="font-medium">{driver.contributionPct}% impact</span>
                      </div>
                      <Progress value={driver.contributionPct} className="h-1.5" />
                    </div>
                  ))}
                  {!strokeRisk?.drivers?.length && <p className="text-sm text-muted-foreground">Not enough data.</p>}
                </div>
              </div>

              <div className="pt-4 border-t border-border/40">
                <h4 className="text-sm font-medium uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
                  <TrendingDown className="h-4 w-4 text-success" /> Modifiable Impact
                </h4>
                <ul className="space-y-2">
                  {strokeRisk?.modifiableImpact?.map((mod, i) => (
                    <li key={i} className="text-sm flex justify-between bg-muted/50 p-2 rounded">
                      <span className="text-muted-foreground">{mod.action}</span>
                      <span className="font-medium text-success">-{mod.deltaPct.toFixed(1)}%</span>
                    </li>
                  ))}
                  {!strokeRisk?.modifiableImpact?.length && <p className="text-sm text-muted-foreground">No recommendations available.</p>}
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Bio Age */}
        <Card className="border-border/60 shadow-sm flex flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-primary" /> Biological Age
            </CardTitle>
            <CardDescription>{bioAge?.model || 'Phenotypic Age Model'}</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col gap-6">
            <div className="grid grid-cols-2 gap-4 bg-muted/30 p-4 rounded-xl border border-border/40">
              <div>
                <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Chronological</div>
                <div className="text-3xl font-serif font-medium">{bioAge?.chronologicalAge || '--'}</div>
              </div>
              <div>
                <div className="text-xs text-primary font-medium uppercase tracking-wider mb-1">Biological</div>
                <div className="flex items-baseline gap-2">
                  <div className="text-3xl font-serif font-medium">{bioAge?.biologicalAge?.toFixed(1) || '--'}</div>
                  {bioAge?.delta && (
                    <span className={`text-sm font-medium ${bioAge.delta > 0 ? 'text-danger' : 'text-success'}`}>
                      {bioAge.delta > 0 ? '+' : ''}{bioAge.delta.toFixed(1)} yr
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-4 flex-1">
              <h4 className="text-sm font-medium uppercase tracking-wider text-muted-foreground mb-3">Component Analysis</h4>
              <div className="space-y-3">
                {bioAge?.components?.map((comp, i) => (
                  <div key={i} className="flex justify-between items-center border-b border-border/40 last:border-0 pb-2">
                    <span className="text-sm">{comp.label}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-muted-foreground">{comp.value}</span>
                      <span className={`text-xs font-medium w-12 text-right ${comp.weight > 0 ? 'text-danger' : 'text-success'}`}>
                        {comp.weight > 0 ? '+' : ''}{comp.weight.toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
                {!bioAge?.components?.length && <p className="text-sm text-muted-foreground">Not enough biomarker data to compute components.</p>}
              </div>
            </div>
            
            {bioAge?.notes && (
              <p className="text-sm text-muted-foreground italic bg-muted/30 p-3 rounded-lg">
                "{bioAge.notes}"
              </p>
            )}
          </CardContent>
        </Card>

        {/* VO2 Target */}
        <Card className="border-border/60 shadow-sm lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HeartPulse className="h-5 w-5 text-warning" /> VO2 Max Trajectory
            </CardTitle>
            <CardDescription>Cardiorespiratory fitness targeting for longevity</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-6">
                <div>
                  <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Current ({vo2Target?.ageBand || 'Age Band'})</div>
                  <div className="flex items-baseline gap-2">
                    <div className="text-4xl font-serif font-medium">{vo2Target?.currentVo2?.toFixed(1) || '--'}</div>
                    <span className="text-sm text-muted-foreground font-medium">mL/kg/min</span>
                  </div>
                  {vo2Target?.percentile && (
                    <div className="mt-1 text-sm text-primary font-medium">{vo2Target.percentile}th percentile</div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-border/40">
                  <div>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">1y Target</div>
                    <div className="text-2xl font-serif font-medium">{vo2Target?.target1y?.toFixed(1) || '--'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">5y Target</div>
                    <div className="text-2xl font-serif font-medium">{vo2Target?.target5y?.toFixed(1) || '--'}</div>
                  </div>
                </div>
              </div>
              
              <div className="md:col-span-2 space-y-4">
                <div className="bg-muted/30 p-4 rounded-xl border border-border/40">
                  <h4 className="text-sm font-medium uppercase tracking-wider text-primary mb-3 flex items-center gap-2">
                    <Target className="h-4 w-4" /> Weekly Prescription
                  </h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-2xl font-serif font-medium">{vo2Target?.weeklyZone2Minutes || '--'}</div>
                      <div className="text-sm text-muted-foreground mt-1">minutes Zone 2</div>
                    </div>
                    <div>
                      <div className="text-2xl font-serif font-medium">{vo2Target?.weeklyVo2IntervalMinutes || '--'}</div>
                      <div className="text-sm text-muted-foreground mt-1">minutes High Intensity</div>
                    </div>
                  </div>
                </div>
                
                {vo2Target?.rationale && (
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {vo2Target.rationale}
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

      </div>
    </div>
  );
}
