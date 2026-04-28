import { useListAnalyses, useGenerateAnalysis, useGetAnalysis, getListAnalysesQueryKey, getGetAnalysisQueryKey } from "@workspace/api-client-react";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { FileText, Download, Loader2, Sparkles } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { renderSafeMarkdown } from "@/lib/safeMarkdown";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  Table,
  BorderStyle,
} from "docx";
import { saveAs } from "file-saver";
import { markdownToDocxBlocks } from "@/lib/markdownToDocx";

// Word export uses the shared markdown -> DOCX converter in lib/markdownToDocx.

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
    // causing the export to silently fail. Markdown is sanitized (DOMPurify)
    // before injection because the container is briefly attached to the live
    // DOM so html2canvas can capture it.
    const html = renderSafeMarkdown(activeDossier.markdown);
    const container = document.createElement("div");
    // Render fully onscreen but parked far to the left so the user does not
    // see it. We must NOT use visibility:hidden, display:none, or opacity:0
    // here — html2canvas honors those on cloned nodes and the result is a
    // blank capture (which was producing empty PDF pages).
    container.style.cssText = [
      "position:absolute",
      "left:-100000px",
      "top:0",
      "width:794px", // A4 width @ 96dpi
      "padding:48px 56px",
      "box-sizing:border-box",
      "background:#ffffff",
      "color:#1e293b",
      "font-family:Georgia, 'Times New Roman', serif",
      "font-size:14px",
      "line-height:1.55",
      "pointer-events:none",
    ].join(";");

    const safeDate = new Date(activeDossier.createdAt).toLocaleDateString();
    const inlineStyles = `
      <style>
        .lng-pdf h1 { font-family: Georgia, serif; color: #0f172a; font-size: 28px; font-weight: 600; margin: 24px 0 14px; }
        .lng-pdf h2 { font-family: Georgia, serif; color: #0f172a; font-size: 21px; font-weight: 600; margin: 22px 0 10px; border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; }
        .lng-pdf h3 { font-family: Georgia, serif; color: #1e293b; font-size: 17px; font-weight: 600; margin: 18px 0 8px; }
        .lng-pdf h4 { font-family: Georgia, serif; color: #334155; font-size: 15px; font-weight: 600; margin: 14px 0 6px; }
        .lng-pdf p { margin: 0 0 10px; color: #334155; font-family: Helvetica, Arial, sans-serif; }
        .lng-pdf ul, .lng-pdf ol { margin: 0 0 12px 22px; padding: 0; color: #334155; font-family: Helvetica, Arial, sans-serif; }
        .lng-pdf li { margin: 0 0 5px; }
        .lng-pdf strong { color: #0f172a; font-weight: 600; }
        .lng-pdf em { color: #475569; font-style: italic; }
        .lng-pdf code { background: #f1f5f9; color: #0f172a; padding: 1px 4px; border-radius: 2px; font-family: 'Courier New', monospace; font-size: 13px; }
        .lng-pdf pre { background: #f8fafc; color: #0f172a; padding: 10px; border-radius: 3px; font-family: 'Courier New', monospace; font-size: 12px; white-space: pre-wrap; word-wrap: break-word; }
        .lng-pdf blockquote { border-left: 3px solid #cbd5e1; margin: 10px 0; padding: 6px 14px; color: #475569; font-style: italic; background: #f8fafc; }
        .lng-pdf table { border-collapse: collapse; width: 100%; margin: 10px 0; font-family: Helvetica, Arial, sans-serif; font-size: 13px; }
        .lng-pdf th, .lng-pdf td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
        .lng-pdf th { background: #f1f5f9; font-weight: 600; color: #0f172a; }
        .lng-pdf hr { border: none; border-top: 1px solid #e2e8f0; margin: 16px 0; }
        .lng-pdf a { color: #2563eb; text-decoration: none; }
      </style>
    `;
    container.innerHTML = `
      ${inlineStyles}
      <div class="lng-pdf">
        <div style="text-align:center; border-bottom:2px solid #cbd5e1; padding-bottom:18px; margin-bottom:24px;">
          <div style="font-family:Georgia, serif; color:#0f172a; font-size:30px; font-weight:600;">Clinical Longevity Dossier</div>
          <div style="color:#64748b; margin-top:8px; font-size:13px; font-family:Helvetica, Arial, sans-serif;">Generated ${safeDate}</div>
        </div>
        ${html}
        <div style="margin-top:36px; padding-top:14px; border-top:1px solid #e2e8f0; font-size:10px; color:#64748b; text-align:center; font-style:italic; font-family:Helvetica, Arial, sans-serif;">
          This document is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician. Discuss all findings with your doctor before acting on them.
        </div>
      </div>
    `;
    document.body.appendChild(container);

    try {
      // Wait one frame so the browser lays out the element before we capture it.
      await new Promise<void>((r) => requestAnimationFrame(() => r()));

      const canvas = await html2canvas(container, {
        scale: 1.5,
        backgroundColor: "#ffffff",
        useCORS: true,
        logging: false,
        windowWidth: container.scrollWidth,
        windowHeight: container.scrollHeight,
      });

      if (canvas.width === 0 || canvas.height === 0) {
        throw new Error("Captured canvas is empty.");
      }

      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageWmm = pdf.internal.pageSize.getWidth();
      const pageHmm = pdf.internal.pageSize.getHeight();
      const pxPerMm = canvas.width / pageWmm;
      const pageHpx = Math.floor(pageHmm * pxPerMm);

      // Slice the captured canvas vertically into page-sized chunks and add
      // each as its own page. Avoids browser canvas size limits and guarantees
      // every page is fully drawn.
      let yOffset = 0;
      let pageIndex = 0;
      while (yOffset < canvas.height) {
        const sliceHeight = Math.min(pageHpx, canvas.height - yOffset);
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = sliceHeight;
        const ctx = slice.getContext("2d");
        if (!ctx) throw new Error("Could not get 2D context for slice.");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, slice.width, slice.height);
        ctx.drawImage(canvas, 0, yOffset, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
        const sliceData = slice.toDataURL("image/jpeg", 0.92);
        const sliceHmm = sliceHeight / pxPerMm;
        if (pageIndex > 0) pdf.addPage();
        pdf.addImage(sliceData, "JPEG", 0, 0, pageWmm, sliceHmm);
        yOffset += sliceHeight;
        pageIndex++;
      }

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
      const blocks = markdownToDocxBlocks(activeDossier.markdown);
      const generatedDate = new Date(activeDossier.createdAt).toLocaleDateString();

      const titleBlocks: Array<Paragraph | Table> = [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: "Clinical Longevity Dossier",
              bold: true,
              size: 40,
              font: "Georgia",
              color: "0F172A",
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 360 },
          border: { bottom: { color: "CBD5E1", style: BorderStyle.SINGLE, size: 6, space: 6 } },
          children: [
            new TextRun({ text: `Generated ${generatedDate}`, italics: true, size: 20, color: "64748B" }),
          ],
        }),
      ];

      const disclaimerBlocks: Paragraph[] = [
        new Paragraph({
          spacing: { before: 480 },
          border: { top: { color: "E2E8F0", style: BorderStyle.SINGLE, size: 6, space: 6 } },
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({
              text: "This document is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician. Discuss all findings with your doctor before acting on them.",
              italics: true,
              size: 16,
              color: "64748B",
            }),
          ],
        }),
      ];

      const doc = new Document({
        creator: "Longevity Analyst",
        title: "Clinical Longevity Dossier",
        styles: {
          default: {
            document: { run: { font: "Calibri", size: 22 } },
            heading1: {
              run: { font: "Georgia", size: 36, bold: true, color: "0F172A" },
              paragraph: { spacing: { before: 360, after: 180 } },
            },
            heading2: {
              run: { font: "Georgia", size: 28, bold: true, color: "0F172A" },
              paragraph: { spacing: { before: 280, after: 140 }, border: { bottom: { color: "E2E8F0", style: BorderStyle.SINGLE, size: 6, space: 4 } } },
            },
            heading3: {
              run: { font: "Georgia", size: 24, bold: true, color: "1E293B" },
              paragraph: { spacing: { before: 220, after: 100 } },
            },
            heading4: {
              run: { font: "Georgia", size: 22, bold: true, color: "334155" },
              paragraph: { spacing: { before: 180, after: 80 } },
            },
          },
        },
        numbering: {
          config: [
            {
              reference: "ordered-list",
              levels: [
                { level: 0, format: "decimal", text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
                { level: 1, format: "lowerLetter", text: "%2.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1440, hanging: 360 } } } },
                { level: 2, format: "lowerRoman", text: "%3.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 2160, hanging: 360 } } } },
              ],
            },
          ],
        },
        sections: [
          {
            properties: {
              page: {
                size: { width: 11906, height: 16838 }, // A4 (twentieths of a point)
                margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
              },
            },
            children: [...titleBlocks, ...blocks, ...disclaimerBlocks],
          },
        ],
      });

      const blob = await Packer.toBlob(doc);
      saveAs(blob, `Dossier_${new Date(activeDossier.createdAt).toISOString().split("T")[0]}.docx`);
      toast({ title: "Word Export Complete" });
    } catch (e) {
      console.error("Dossier Word export failed:", e);
      toast({
        title: "Export Failed",
        description: e instanceof Error ? e.message : "Could not generate Word doc.",
        variant: "destructive",
      });
    }
  };

  // Auto-select the most recent dossier once the list loads. Done in an
  // effect (not during render) to avoid React's "cannot update state during
  // render" warning under StrictMode and to be robust to list refetches.
  useEffect(() => {
    if (!activeDossierId && dossiers && dossiers.length > 0) {
      setActiveDossierId(dossiers[0].id);
    }
  }, [activeDossierId, dossiers]);

  if (isLoading) return <Skeleton className="h-[600px] w-full" />;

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
                      dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(activeDossier.markdown) }}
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
