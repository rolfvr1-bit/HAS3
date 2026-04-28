import { useGenerateAnalysis, useGetLatestAnalysis, getGetLatestAnalysisQueryKey } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FileText, Download, Loader2, RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { marked } from "marked";
import html2canvas from "html2canvas";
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
    
    const div = document.createElement("div");
    // Strict A4 styling for rendering
    div.className = "prose prose-slate max-w-none bg-white";
    div.style.width = "210mm"; 
    div.style.minHeight = "297mm"; 
    div.style.padding = "15mm";
    div.style.position = "absolute";
    div.style.left = "-9999px";
    div.style.top = "0";
    div.style.boxSizing = "border-box";
    div.style.fontSize = "12px"; // Compact font to ensure it fits one page
    
    const html = await marked.parse(summary.markdown);
    
    div.innerHTML = `
      <div style="font-family: Inter, sans-serif; color: #1e293b; line-height: 1.5;">
        ${html}
      </div>
      <div style="margin-top: 30px; padding-top: 15px; border-top: 1px solid #cbd5e1; font-size: 9px; color: #64748b; text-align: center;">
        This document is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician. Discuss all findings with your doctor before acting on them.
      </div>
    `;
    
    document.body.appendChild(div);

    try {
      const canvas = await html2canvas(div, { scale: 2, useCORS: true });
      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      
      pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
      pdf.save(`DoctorSummary_${new Date().toISOString().split('T')[0]}.pdf`);
      toast({ title: "PDF Export Complete" });
    } catch (e) {
      toast({ title: "Export Failed", description: "Could not generate PDF.", variant: "destructive" });
    } finally {
      document.body.removeChild(div);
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
