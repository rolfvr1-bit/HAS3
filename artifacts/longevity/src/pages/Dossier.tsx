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
import html2canvas from "html2canvas";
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
    
    // Create a hidden div to render markdown to HTML
    const div = document.createElement("div");
    // Apply clinical styling directly to the container
    div.className = "prose prose-slate max-w-none bg-white p-12";
    div.style.width = "210mm"; // A4 width
    div.style.position = "absolute";
    div.style.left = "-9999px";
    div.style.top = "0";
    
    // Convert markdown to HTML safely
    const html = await marked.parse(activeDossier.markdown);
    
    div.innerHTML = `
      <div style="text-align: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 30px;">
        <h1 style="font-family: Georgia, serif; color: #0f172a; margin: 0;">Clinical Longevity Dossier</h1>
        <p style="color: #64748b; margin-top: 10px;">Generated ${new Date(activeDossier.createdAt).toLocaleDateString()}</p>
      </div>
      <div style="font-family: Inter, sans-serif; color: #334155; line-height: 1.6;">
        ${html}
      </div>
      <div style="margin-top: 50px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #94a3b8; text-align: center;">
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
      
      let heightLeft = pdfHeight;
      let position = 0;
      const pageHeight = pdf.internal.pageSize.getHeight();

      pdf.addImage(imgData, "PNG", 0, position, pdfWidth, pdfHeight);
      heightLeft -= pageHeight;

      while (heightLeft >= 0) {
        position = heightLeft - pdfHeight;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;
      }

      pdf.save(`Dossier_${new Date(activeDossier.createdAt).toISOString().split('T')[0]}.pdf`);
      toast({ title: "PDF Export Complete" });
    } catch (e) {
      toast({ title: "Export Failed", description: "Could not generate PDF.", variant: "destructive" });
    } finally {
      document.body.removeChild(div);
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
