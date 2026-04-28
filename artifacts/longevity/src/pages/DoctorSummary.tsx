import { useGenerateAnalysis, useGetLatestAnalysis, getGetLatestAnalysisQueryKey } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FileText, Download, Loader2, RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { marked } from "marked";
import jsPDF from "jspdf";

export default function DoctorSummary() {
  const { data: summary, isLoading, isError } = useGetLatestAnalysis({ kind: "DOCTOR_SUMMARY" });
  const generateAnalysis = useGenerateAnalysis();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const onGenerate = () => {
    generateAnalysis.mutate({
      data: { kind: "DOCTOR_SUMMARY" }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetLatestAnalysisQueryKey({ kind: "DOCTOR_SUMMARY" }) });
        toast({ title: "Summary generated", description: "Your doctor summary is ready." });
      },
      onError: () => toast({ title: "Error", description: "Failed to generate summary.", variant: "destructive" })
    });
  };

  const handleExportPDF = async () => {
    if (!summary?.markdown) return;
    toast({ title: "Generating PDF...", description: "This may take a moment." });

    // Build a fully self-contained, inline-styled HTML node. We avoid Tailwind
    // classes here because Tailwind v4 emits oklch() colors that html2canvas
    // (used by jsPDF.html under the hood) cannot parse, which was causing the
    // export to silently fail.
    const html = await marked.parse(summary.markdown);
    const container = document.createElement("div");
    container.style.cssText = [
      "position:fixed",
      "left:-10000px",
      "top:0",
      "width:180mm", // A4 width minus 15mm horizontal margin
      "background:#ffffff",
      "color:#1e293b",
      "font-family:Helvetica, Arial, sans-serif",
      "font-size:9.5pt",
      "line-height:1.4",
      "padding:0",
    ].join(";");

    const inlineStyles = `
      <style>
        .lng-pdf h1 { font-family: Georgia, serif; color: #0f172a; font-size: 16pt; font-weight: 600; margin: 6pt 0 6pt; border-bottom: 1pt solid #cbd5e1; padding-bottom: 3pt; }
        .lng-pdf h2 { font-family: Georgia, serif; color: #0f172a; font-size: 12pt; font-weight: 600; margin: 8pt 0 4pt; }
        .lng-pdf h3 { font-family: Georgia, serif; color: #1e293b; font-size: 10.5pt; font-weight: 600; margin: 6pt 0 3pt; }
        .lng-pdf h4 { font-family: Georgia, serif; color: #334155; font-size: 9.5pt; font-weight: 600; margin: 5pt 0 2pt; }
        .lng-pdf p { margin: 0 0 4pt; color: #334155; }
        .lng-pdf ul, .lng-pdf ol { margin: 0 0 4pt 14pt; padding: 0; color: #334155; }
        .lng-pdf li { margin: 0 0 2pt; }
        .lng-pdf strong { color: #0f172a; font-weight: 600; }
        .lng-pdf em { color: #475569; font-style: italic; }
        .lng-pdf code { background: #f1f5f9; color: #0f172a; padding: 0.5pt 3pt; border-radius: 2pt; font-family: 'Courier New', monospace; font-size: 8.5pt; }
        .lng-pdf table { border-collapse: collapse; width: 100%; margin: 4pt 0; font-size: 8.5pt; }
        .lng-pdf th, .lng-pdf td { border: 0.5pt solid #cbd5e1; padding: 2pt 4pt; text-align: left; vertical-align: top; }
        .lng-pdf th { background: #f1f5f9; font-weight: 600; color: #0f172a; }
        .lng-pdf hr { border: none; border-top: 0.5pt solid #e2e8f0; margin: 6pt 0; }
        .lng-pdf a { color: #2563eb; text-decoration: none; }
      </style>
    `;
    container.innerHTML = `
      ${inlineStyles}
      <div class="lng-pdf">
        ${html}
        <div style="margin-top:14pt; padding-top:6pt; border-top:0.5pt solid #cbd5e1; font-size:7pt; color:#64748b; text-align:center; font-style:italic;">
          This document is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician. Discuss all findings with your doctor before acting on them.
        </div>
      </div>
    `;
    document.body.appendChild(container);

    try {
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      await pdf.html(container, {
        x: 15,
        y: 15,
        width: 180,
        windowWidth: container.scrollWidth || 800,
        autoPaging: "text",
        margin: [15, 15, 15, 15],
        html2canvas: {
          scale: 0.45,
          useCORS: true,
          backgroundColor: "#ffffff",
          logging: false,
        },
      });
      pdf.save(`DoctorSummary_${new Date().toISOString().split("T")[0]}.pdf`);
      toast({ title: "PDF Export Complete" });
    } catch (e) {
      console.error("Doctor summary PDF export failed:", e);
      toast({
        title: "Export Failed",
        description: e instanceof Error ? e.message : "Could not generate PDF.",
        variant: "destructive",
      });
    } finally {
      if (container.parentNode) container.parentNode.removeChild(container);
    }
  };

  if (isLoading) return <Skeleton className="h-[800px] w-full max-w-4xl mx-auto" />;

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-4xl mx-auto flex flex-col items-center">
      <div className="flex flex-col gap-2 w-full text-left">
        <h1 className="text-3xl font-serif font-medium tracking-tight">Doctor Summary</h1>
        <p className="text-muted-foreground">High-density one-page A4 summary for your physician.</p>
      </div>

      <div className="w-full flex justify-between items-center bg-muted/30 p-4 rounded-xl border border-border/40">
        <div className="text-sm text-muted-foreground">
          {summary ? `Last generated: ${new Date(summary.createdAt).toLocaleString()}` : 'No summary generated yet.'}
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={onGenerate} disabled={generateAnalysis.isPending}>
            {generateAnalysis.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
            {summary ? 'Regenerate' : 'Generate Summary'}
          </Button>
          {summary && (
            <Button onClick={handleExportPDF}>
              <Download className="h-4 w-4 mr-2" /> Export to PDF
            </Button>
          )}
        </div>
      </div>

      {summary ? (
        <Card className="w-full border-border/60 shadow-md bg-white overflow-hidden" style={{ minHeight: '800px' }}>
          <CardContent className="p-0">
            <div 
              className="prose prose-sm prose-slate max-w-none p-8 md:p-12 text-slate-800 prose-headings:font-serif prose-headings:font-medium prose-h1:text-2xl prose-h1:border-b prose-h1:pb-2 prose-h2:text-lg prose-h2:mt-4 prose-h2:mb-2 prose-p:my-1 prose-li:my-0.5 prose-ul:my-2 prose-table:my-4"
              dangerouslySetInnerHTML={{ __html: marked.parse(summary.markdown) as string }}
            />
            <div className="px-8 md:px-12 py-6 border-t border-slate-200 bg-slate-50 text-[10px] text-slate-500 text-center italic">
              This document is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician. Discuss all findings with your doctor before acting on them.
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="w-full border-border/60 shadow-sm border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-32 text-center">
            <FileText className="h-16 w-16 text-muted mb-4" />
            <h3 className="text-xl font-medium">Generate your summary</h3>
            <p className="text-muted-foreground max-w-md mt-2 mb-8">
              This will create a highly condensed, single-page clinical snapshot combining your vitals, biomarker zones, active risk drivers, and current supplements perfectly formatted for a 10-minute doctor visit.
            </p>
            <Button size="lg" onClick={onGenerate} disabled={generateAnalysis.isPending}>
              {generateAnalysis.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Generate One-Pager
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
