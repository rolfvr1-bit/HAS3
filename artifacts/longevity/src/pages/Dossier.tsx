import { useListAnalyses, useGenerateAnalysis, useGetAnalysis, getListAnalysesQueryKey, getGetAnalysisQueryKey } from "@workspace/api-client-react";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { FileText, Download, Loader2, Sparkles } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { marked } from "marked";
import jsPDF from "jspdf";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { saveAs } from "file-saver";

export default function Dossier() {
  const { data: dossiers, isLoading } = useListAnalyses({ kind: "DOSSIER" });
  const generateAnalysis = useGenerateAnalysis();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState("");
  const [activeDossierId, setActiveDossierId] = useState<number | null>(null);

  const { data: activeDossier, isLoading: loadingActive } = useGetAnalysis(activeDossierId!, { 
    query: { enabled: !!activeDossierId, queryKey: getGetAnalysisQueryKey(activeDossierId!) } 
  });

  const onGenerate = () => {
    generateAnalysis.mutate({
      data: { kind: "DOSSIER", focus: focus || undefined }
    }, {
      onSuccess: (res) => {
        queryClient.invalidateQueries({ queryKey: getListAnalysesQueryKey({ kind: "DOSSIER" }) });
        setActiveDossierId(res.id);
        setOpen(false);
        setFocus("");
        toast({ title: "Dossier generated", description: "Your clinical dossier is ready." });
      },
      onError: () => toast({ title: "Error", description: "Failed to generate dossier.", variant: "destructive" })
    });
  };

  const handleExportPDF = async () => {
    if (!activeDossier?.markdown) return;
    toast({ title: "Generating PDF...", description: "This may take a moment." });

    // Build a fully self-contained, inline-styled HTML node. We deliberately
    // avoid Tailwind classes here because Tailwind v4 emits oklch() colors that
    // html2canvas (used by jsPDF.html under the hood) cannot parse, which was
    // causing the export to silently fail.
    const html = await marked.parse(activeDossier.markdown);
    const container = document.createElement("div");
    container.style.cssText = [
      "position:fixed",
      "left:-10000px",
      "top:0",
      "width:170mm", // A4 width minus 20mm horizontal margin
      "background:#ffffff",
      "color:#1e293b",
      "font-family:Georgia, 'Times New Roman', serif",
      "font-size:11pt",
      "line-height:1.55",
      "padding:0",
    ].join(";");

    const safeDate = new Date(activeDossier.createdAt).toLocaleDateString();
    const inlineStyles = `
      <style>
        .lng-pdf h1 { font-family: Georgia, serif; color: #0f172a; font-size: 22pt; font-weight: 600; margin: 18pt 0 10pt; }
        .lng-pdf h2 { font-family: Georgia, serif; color: #0f172a; font-size: 16pt; font-weight: 600; margin: 16pt 0 8pt; border-bottom: 1px solid #e2e8f0; padding-bottom: 4pt; }
        .lng-pdf h3 { font-family: Georgia, serif; color: #1e293b; font-size: 13pt; font-weight: 600; margin: 12pt 0 6pt; }
        .lng-pdf h4 { font-family: Georgia, serif; color: #334155; font-size: 11pt; font-weight: 600; margin: 10pt 0 4pt; }
        .lng-pdf p { margin: 0 0 8pt; color: #334155; font-family: Helvetica, Arial, sans-serif; }
        .lng-pdf ul, .lng-pdf ol { margin: 0 0 10pt 18pt; padding: 0; color: #334155; font-family: Helvetica, Arial, sans-serif; }
        .lng-pdf li { margin: 0 0 4pt; }
        .lng-pdf strong { color: #0f172a; font-weight: 600; }
        .lng-pdf em { color: #475569; font-style: italic; }
        .lng-pdf code { background: #f1f5f9; color: #0f172a; padding: 1pt 4pt; border-radius: 2pt; font-family: 'Courier New', monospace; font-size: 10pt; }
        .lng-pdf pre { background: #f8fafc; color: #0f172a; padding: 8pt; border-radius: 3pt; font-family: 'Courier New', monospace; font-size: 9pt; overflow: hidden; white-space: pre-wrap; word-wrap: break-word; }
        .lng-pdf blockquote { border-left: 3pt solid #cbd5e1; margin: 8pt 0; padding: 4pt 12pt; color: #475569; font-style: italic; background: #f8fafc; }
        .lng-pdf table { border-collapse: collapse; width: 100%; margin: 8pt 0; font-family: Helvetica, Arial, sans-serif; font-size: 10pt; }
        .lng-pdf th, .lng-pdf td { border: 1px solid #cbd5e1; padding: 4pt 6pt; text-align: left; vertical-align: top; }
        .lng-pdf th { background: #f1f5f9; font-weight: 600; color: #0f172a; }
        .lng-pdf hr { border: none; border-top: 1px solid #e2e8f0; margin: 12pt 0; }
        .lng-pdf a { color: #2563eb; text-decoration: none; }
      </style>
    `;
    container.innerHTML = `
      ${inlineStyles}
      <div class="lng-pdf">
        <div style="text-align:center; border-bottom:2px solid #cbd5e1; padding-bottom:14pt; margin-bottom:18pt;">
          <div style="font-family:Georgia, serif; color:#0f172a; font-size:24pt; font-weight:600;">Clinical Longevity Dossier</div>
          <div style="color:#64748b; margin-top:6pt; font-size:10pt; font-family:Helvetica, Arial, sans-serif;">Generated ${safeDate}</div>
        </div>
        ${html}
        <div style="margin-top:28pt; padding-top:10pt; border-top:1px solid #e2e8f0; font-size:8pt; color:#64748b; text-align:center; font-style:italic; font-family:Helvetica, Arial, sans-serif;">
          This document is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician. Discuss all findings with your doctor before acting on them.
        </div>
      </div>
    `;
    document.body.appendChild(container);

    try {
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      // jsPDF.html handles automatic pagination across multiple pages.
      await pdf.html(container, {
        x: 20,
        y: 20,
        width: 170,
        windowWidth: container.scrollWidth || 800,
        autoPaging: "text",
        margin: [20, 20, 20, 20],
        html2canvas: {
          scale: 0.4,
          useCORS: true,
          backgroundColor: "#ffffff",
          logging: false,
        },
      });
      pdf.save(`Dossier_${new Date(activeDossier.createdAt).toISOString().split("T")[0]}.pdf`);
      toast({ title: "PDF Export Complete" });
    } catch (e) {
      console.error("Dossier PDF export failed:", e);
      toast({
        title: "Export Failed",
        description: e instanceof Error ? e.message : "Could not generate PDF.",
        variant: "destructive",
      });
    } finally {
      if (container.parentNode) container.parentNode.removeChild(container);
    }
  };

  const handleExportWord = async () => {
    if (!activeDossier?.markdown) return;
    toast({ title: "Generating Word document..." });

    try {
      // Very basic markdown to DOCX conversion for this demonstration
      const lines = activeDossier.markdown.split('\n');
      const paragraphs = lines.map(line => {
        if (line.startsWith('# ')) return new Paragraph({ children: [new TextRun({ text: line.replace('# ', ''), bold: true, size: 32 })], spacing: { after: 200 } });
        if (line.startsWith('## ')) return new Paragraph({ children: [new TextRun({ text: line.replace('## ', ''), bold: true, size: 28 })], spacing: { before: 200, after: 100 } });
        if (line.startsWith('### ')) return new Paragraph({ children: [new TextRun({ text: line.replace('### ', ''), bold: true, size: 24 })], spacing: { before: 100, after: 100 } });
        if (line.startsWith('- ')) return new Paragraph({ children: [new TextRun({ text: "• " + line.replace('- ', '') })], spacing: { after: 50 }, indent: { left: 720 } });
        if (line.trim() === '') return new Paragraph({ text: "" });
        return new Paragraph({ children: [new TextRun({ text: line })], spacing: { after: 100 } });
      });

      const disclaimer = new Paragraph({
        children: [new TextRun({ text: "\n\nThis document is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician. Discuss all findings with your doctor before acting on them.", italics: true, size: 16, color: "666666" })],
        spacing: { before: 400 }
      });

      const doc = new Document({
        sections: [{ properties: {}, children: [...paragraphs, disclaimer] }]
      });

      const blob = await Packer.toBlob(doc);
      saveAs(blob, `Dossier_${new Date(activeDossier.createdAt).toISOString().split('T')[0]}.docx`);
      toast({ title: "Word Export Complete" });
    } catch (e) {
      toast({ title: "Export Failed", description: "Could not generate Word doc.", variant: "destructive" });
    }
  };

  if (isLoading) return <Skeleton className="h-[600px] w-full" />;

  // Select the latest if none selected
  if (!activeDossierId && dossiers && dossiers.length > 0) {
    setActiveDossierId(dossiers[0].id);
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-serif font-medium tracking-tight">Clinical Dossier</h1>
          <p className="text-muted-foreground">Comprehensive, physician-ready health analysis report.</p>
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="shrink-0"><Sparkles className="h-4 w-4 mr-2" /> Generate New</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Generate Clinical Dossier</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Clinical Focus (Optional)</label>
                <Textarea 
                  placeholder="e.g., Focus heavily on my recent ApoB increase and family history of CAD..." 
                  value={focus}
                  onChange={e => setFocus(e.target.value)}
                  className="min-h-24"
                />
                <p className="text-xs text-muted-foreground">Leave blank for a comprehensive general review.</p>
              </div>
              <Button onClick={onGenerate} className="w-full" disabled={generateAnalysis.isPending}>
                {generateAnalysis.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Analyzing data...</> : "Synthesize Dossier"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {dossiers?.length === 0 ? (
        <Card className="border-border/60 shadow-sm border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-20 text-center">
            <FileText className="h-12 w-12 text-muted mb-4" />
            <h3 className="text-lg font-medium">No Dossiers Yet</h3>
            <p className="text-muted-foreground max-w-md mt-2 mb-6">
              Generate your first comprehensive clinical analysis. The system will synthesize your profile, biomarkers, vitals, and notes into a physician-ready report.
            </p>
            <Button onClick={() => setOpen(true)} variant="outline">Generate First Dossier</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1 space-y-4">
            <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wider mb-2">History</h3>
            <div className="space-y-2">
              {dossiers?.map(d => (
                <button
                  key={d.id}
                  onClick={() => setActiveDossierId(d.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    activeDossierId === d.id 
                      ? 'bg-primary/5 border-primary/20 ring-1 ring-primary/20' 
                      : 'bg-card border-border/40 hover:bg-accent/50'
                  }`}
                >
                  <div className="font-medium text-sm truncate">{d.title}</div>
                  <div className="text-xs text-muted-foreground mt-1">{new Date(d.createdAt).toLocaleDateString()}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3">
            {activeDossierId ? (
              loadingActive ? (
                <Skeleton className="h-[600px] w-full" />
              ) : activeDossier ? (
                <Card className="border-border/60 shadow-sm overflow-hidden bg-card/50">
                  <CardHeader className="border-b border-border/40 bg-muted/20 flex flex-row items-start sm:items-center justify-between gap-4 pb-4">
                    <div>
                      <CardTitle className="font-serif text-2xl">{activeDossier.title}</CardTitle>
                      <CardDescription className="mt-1 flex items-center gap-2">
                        Generated {new Date(activeDossier.createdAt).toLocaleString()}
                        {activeDossier.modelUsed && <span className="px-2 py-0.5 bg-primary/10 text-primary text-xs rounded-full">{activeDossier.modelUsed}</span>}
                      </CardDescription>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <Button variant="outline" size="sm" onClick={handleExportPDF}>
                        <Download className="h-4 w-4 mr-2" /> PDF
                      </Button>
                      <Button variant="outline" size="sm" onClick={handleExportWord}>
                        <Download className="h-4 w-4 mr-2" /> Word
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div 
                      className="prose prose-slate prose-sm md:prose-base max-w-none p-6 md:p-10 bg-white dark:bg-card text-slate-800 dark:text-card-foreground marker:text-primary prose-headings:font-serif prose-headings:font-medium prose-h1:text-3xl prose-h2:text-xl prose-h3:text-lg prose-a:text-primary"
                      dangerouslySetInnerHTML={{ __html: marked.parse(activeDossier.markdown) as string }}
                    />
                    <div className="px-6 md:px-10 py-6 border-t border-border/40 bg-muted/10 text-xs text-muted-foreground text-center italic">
                      This document is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician. Discuss all findings with your doctor before acting on them.
                    </div>
                  </CardContent>
                </Card>
              ) : null
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
