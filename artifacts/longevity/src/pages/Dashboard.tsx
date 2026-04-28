import { useGetDashboardSummary, useGetLatestBiomarkers, useListBiomarkerTriggers } from "@workspace/api-client-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Activity, AlertCircle, TrendingDown, TrendingUp, Beaker, FileText, Pill, Download } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { useRef } from "react";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { useToast } from "@/hooks/use-toast";
import { TrendsSection } from "@/components/TrendsSection";

export default function Dashboard() {
  const { data: summary, isLoading: loadingSummary } = useGetDashboardSummary();
  const { data: biomarkers, isLoading: loadingBiomarkers } = useGetLatestBiomarkers();
  const { data: triggers, isLoading: loadingTriggers } = useListBiomarkerTriggers();
  const exportRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const handleExportPDF = async () => {
    const node = exportRef.current;
    if (!node) return;
    toast({ title: "Generating PDF...", description: "This may take a moment." });
    try {
      const canvas = await html2canvas(node, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const imgHeight = (canvas.height * pdfWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = 0;
      const imgData = canvas.toDataURL("image/png");
      pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);
      heightLeft -= pdfHeight;
      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);
        heightLeft -= pdfHeight;
      }
      pdf.save(`Dashboard_${new Date().toISOString().split("T")[0]}.pdf`);
      toast({ title: "PDF Export Complete" });
    } catch (e) {
      toast({ title: "Export Failed", description: "Could not generate PDF.", variant: "destructive" });
    }
  };

  if (loadingSummary || loadingBiomarkers || loadingTriggers) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-32 w-full" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-serif font-medium tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">{summary?.headline || "Your clinical longevity overview."}</p>
        </div>
        <Button onClick={handleExportPDF} variant="outline" data-testid="dashboard-export-pdf">
          <Download className="h-4 w-4 mr-2" /> Export Dashboard PDF
        </Button>
      </div>
      <div ref={exportRef} className="space-y-8 bg-background p-2">

      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        <Card className="border-border/60 shadow-sm bg-card/50 backdrop-blur-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Recovery Status</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-serif font-medium">{summary?.recoveryStatus || "Unknown"}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm bg-card/50 backdrop-blur-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Bio Age Delta</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-serif font-medium">
                {summary?.biologicalAgeDelta != null && summary.biologicalAgeDelta > 0 ? "+" : ""}
                {summary?.biologicalAgeDelta ?? "--"}
              </span>
              <span className="text-muted-foreground">years</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm bg-card/50 backdrop-blur-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">10y Stroke Risk</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-serif font-medium">
                {summary?.tenYearStrokeRiskPct != null ? `${summary.tenYearStrokeRiskPct.toFixed(1)}%` : "--"}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm bg-card/50 backdrop-blur-sm" data-testid="card-lifestyle-score">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Lifestyle Score</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-serif font-medium">
                {summary?.lifestyleScore != null ? summary.lifestyleScore : "--"}
              </span>
              {summary?.lifestyleGrade && (
                <span className="text-muted-foreground">{summary.lifestyleGrade}</span>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-6">
          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle>Biomarker Zones</CardTitle>
              <CardDescription>Current status across all tracked markers</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex gap-4">
                <div className="flex-1 rounded-lg bg-success/10 p-4 text-center border border-success/20">
                  <div className="text-3xl font-medium text-success mb-1">{summary?.counts.green || 0}</div>
                  <div className="text-xs uppercase tracking-wider text-success/80 font-medium">Optimal</div>
                </div>
                <div className="flex-1 rounded-lg bg-warning/10 p-4 text-center border border-warning/20">
                  <div className="text-3xl font-medium text-warning mb-1">{summary?.counts.amber || 0}</div>
                  <div className="text-xs uppercase tracking-wider text-warning/80 font-medium">Monitor</div>
                </div>
                <div className="flex-1 rounded-lg bg-danger/10 p-4 text-center border border-danger/20">
                  <div className="text-3xl font-medium text-danger mb-1">{summary?.counts.red || 0}</div>
                  <div className="text-xs uppercase tracking-wider text-danger/80 font-medium">Action</div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/60 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle>Active Triggers</CardTitle>
                <CardDescription>Clinical rules currently firing</CardDescription>
              </div>
              <AlertCircle className="h-5 w-5 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {triggers && triggers.length > 0 ? (
                <div className="space-y-4 mt-4">
                  {triggers.map((trigger, i) => (
                    <div key={i} className="flex items-start gap-3 p-3 rounded-md bg-muted/50">
                      <div className={`mt-0.5 rounded-full p-1 ${
                        trigger.severity === 'urgent' ? 'bg-danger/20 text-danger' : 
                        trigger.severity === 'warn' ? 'bg-warning/20 text-warning' : 'bg-primary/20 text-primary'
                      }`}>
                        <AlertCircle className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-medium text-sm">{trigger.label}</div>
                        <div className="text-sm text-muted-foreground">{trigger.message}</div>
                        <div className="mt-1 text-xs font-medium">
                          {trigger.value} {trigger.unit}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center text-muted-foreground text-sm">
                  No active clinical triggers.
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle>Top Concerns & Wins</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <h4 className="text-sm font-medium uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-danger" /> Needs Attention
                </h4>
                {summary?.topConcerns && summary.topConcerns.length > 0 ? (
                  <ul className="space-y-2">
                    {summary.topConcerns.map((concern, i) => (
                      <li key={i} className="text-sm border-l-2 border-danger/50 pl-3 py-1">{concern}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No pressing concerns identified.</p>
                )}
              </div>
              
              <div>
                <h4 className="text-sm font-medium uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-success" /> Recent Wins
                </h4>
                {summary?.topWins && summary.topWins.length > 0 ? (
                  <ul className="space-y-2">
                    {summary.topWins.map((win, i) => (
                      <li key={i} className="text-sm border-l-2 border-success/50 pl-3 py-1">{win}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">More data needed to identify trends.</p>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-4">
            <Link href="/biomarkers" className="flex items-center gap-3 p-4 rounded-xl border border-border/60 bg-card hover:bg-accent/50 transition-colors shadow-sm">
              <div className="bg-primary/10 p-2 rounded-lg text-primary">
                <Beaker className="h-5 w-5" />
              </div>
              <div>
                <div className="font-medium text-sm">Biomarkers</div>
                <div className="text-xs text-muted-foreground">{summary?.counts.biomarkers || 0} records</div>
              </div>
            </Link>
            
            <Link href="/medications" className="flex items-center gap-3 p-4 rounded-xl border border-border/60 bg-card hover:bg-accent/50 transition-colors shadow-sm">
              <div className="bg-primary/10 p-2 rounded-lg text-primary">
                <Pill className="h-5 w-5" />
              </div>
              <div>
                <div className="font-medium text-sm">Medications</div>
                <div className="text-xs text-muted-foreground">{(summary?.counts.medications || 0) + (summary?.counts.supplements || 0)} active</div>
              </div>
            </Link>

            <Link href="/files" className="flex items-center gap-3 p-4 rounded-xl border border-border/60 bg-card hover:bg-accent/50 transition-colors shadow-sm">
              <div className="bg-primary/10 p-2 rounded-lg text-primary">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <div className="font-medium text-sm">Files</div>
                <div className="text-xs text-muted-foreground">{summary?.counts.files || 0} documents</div>
              </div>
            </Link>

            <Link href="/vitals" className="flex items-center gap-3 p-4 rounded-xl border border-border/60 bg-card hover:bg-accent/50 transition-colors shadow-sm">
              <div className="bg-primary/10 p-2 rounded-lg text-primary">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <div className="font-medium text-sm">Vitals</div>
                <div className="text-xs text-muted-foreground">Track metrics</div>
              </div>
            </Link>
          </div>
        </div>
      </div>
      <TrendsSection />

      <p className="text-xs text-muted-foreground italic text-center pt-4 border-t border-border/40">
        This dashboard is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician.
      </p>
      </div>
    </div>
  );
}
