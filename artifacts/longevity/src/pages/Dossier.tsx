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
import html2canvas from "html2canvas";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  ExternalHyperlink,
  ShadingType,
} from "docx";
import type { ParagraphChild } from "docx";
import { saveAs } from "file-saver";
import { Lexer } from "marked";
import type { Token, Tokens } from "marked";

// ---------------------------------------------------------------------------
// Markdown -> DOCX converter
// ---------------------------------------------------------------------------
// Walks marked's lexer tokens and emits properly structured Paragraph/Table
// elements so the resulting Word document has real headings, lists, tables,
// and inline formatting (bold/italic/code/links) — instead of the previous
// naive line-by-line transform that left raw markdown markers in the output.

type DocxBlock = Paragraph | Table;

function inlineRuns(tokens: Token[] | undefined, opts: { bold?: boolean; italics?: boolean; strike?: boolean; code?: boolean } = {}): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  if (!tokens) return out;
  for (const t of tokens) {
    switch (t.type) {
      case "text": {
        const tt = t as Tokens.Text;
        if (tt.tokens && tt.tokens.length) {
          out.push(...inlineRuns(tt.tokens, opts));
        } else {
          out.push(new TextRun({
            text: decodeEntities(tt.text),
            bold: opts.bold,
            italics: opts.italics,
            strike: opts.strike,
            font: opts.code ? "Consolas" : undefined,
            size: opts.code ? 20 : undefined,
            color: opts.code ? "0F172A" : undefined,
            shading: opts.code ? { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" } : undefined,
          }));
        }
        break;
      }
      case "strong": {
        out.push(...inlineRuns((t as Tokens.Strong).tokens, { ...opts, bold: true }));
        break;
      }
      case "em": {
        out.push(...inlineRuns((t as Tokens.Em).tokens, { ...opts, italics: true }));
        break;
      }
      case "del": {
        out.push(...inlineRuns((t as Tokens.Del).tokens, { ...opts, strike: true }));
        break;
      }
      case "codespan": {
        out.push(new TextRun({
          text: decodeEntities((t as Tokens.Codespan).text),
          font: "Consolas",
          size: 20,
          color: "0F172A",
          shading: { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" },
        }));
        break;
      }
      case "link": {
        const lk = t as Tokens.Link;
        const linkChildren = inlineRuns(lk.tokens, { ...opts });
        // Recolor children blue + underline; ExternalHyperlink supports children.
        const styled = linkChildren.map((c) =>
          c instanceof TextRun
            ? new TextRun({
                text: (c as unknown as { text?: string }).text ?? "",
                bold: opts.bold,
                italics: opts.italics,
                strike: opts.strike,
                color: "2563EB",
                underline: {},
              })
            : c,
        );
        out.push(new ExternalHyperlink({ link: lk.href, children: styled }));
        break;
      }
      case "br": {
        out.push(new TextRun({ break: 1 }));
        break;
      }
      case "image": {
        const im = t as Tokens.Image;
        out.push(new TextRun({ text: `[${im.text || im.href}]`, italics: true, color: "64748B" }));
        break;
      }
      case "html": {
        // Strip raw HTML tags, keep text content as-is
        const text = (t as Tokens.HTML).text.replace(/<[^>]+>/g, "");
        if (text.trim()) out.push(new TextRun({ text, ...opts }));
        break;
      }
      case "escape": {
        out.push(new TextRun({ text: (t as Tokens.Escape).text, ...opts }));
        break;
      }
      default: {
        const anyTok = t as { text?: string; tokens?: Token[] };
        if (anyTok.tokens) out.push(...inlineRuns(anyTok.tokens, opts));
        else if (typeof anyTok.text === "string") out.push(new TextRun({ text: decodeEntities(anyTok.text), ...opts }));
      }
    }
  }
  return out;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function listItemBlocks(item: Tokens.ListItem, ordered: boolean, depth: number): Paragraph[] {
  const out: Paragraph[] = [];
  // marked nests block tokens inside list items; the first text-ish block
  // becomes the bullet line, subsequent block tokens become continuation lines
  // or nested lists.
  let firstLineEmitted = false;
  for (const tok of item.tokens) {
    if (tok.type === "list") {
      const nested = tok as Tokens.List;
      for (const ni of nested.items) {
        out.push(...listItemBlocks(ni, !!nested.ordered, depth + 1));
      }
      continue;
    }
    if (tok.type === "text" || tok.type === "paragraph") {
      const inlineToks = (tok as Tokens.Text | Tokens.Paragraph).tokens ?? [];
      const runs = inlineRuns(inlineToks);
      if (!firstLineEmitted) {
        firstLineEmitted = true;
        out.push(
          new Paragraph({
            children: runs,
            spacing: { before: 40, after: 40 },
            ...(ordered
              ? { numbering: { reference: "ordered-list", level: Math.min(depth, 2) } }
              : { bullet: { level: Math.min(depth, 2) } }),
          }),
        );
      } else {
        out.push(
          new Paragraph({
            children: runs,
            spacing: { before: 20, after: 40 },
            indent: { left: (depth + 1) * 360 + 360 },
          }),
        );
      }
      continue;
    }
    if (tok.type === "code") {
      const c = tok as Tokens.Code;
      out.push(
        new Paragraph({
          children: [new TextRun({ text: c.text, font: "Consolas", size: 18, color: "0F172A" })],
          shading: { type: ShadingType.CLEAR, color: "auto", fill: "F8FAFC" },
          spacing: { before: 60, after: 60 },
          indent: { left: (depth + 1) * 360 + 360 },
        }),
      );
      continue;
    }
  }
  if (!firstLineEmitted) {
    out.push(
      new Paragraph({
        children: [new TextRun({ text: "" })],
        ...(ordered
          ? { numbering: { reference: "ordered-list", level: Math.min(depth, 2) } }
          : { bullet: { level: Math.min(depth, 2) } }),
      }),
    );
  }
  return out;
}

function tableCell(content: ParagraphChild[], opts: { header?: boolean; align?: "left" | "center" | "right" | null } = {}): TableCell {
  const alignment =
    opts.align === "center"
      ? AlignmentType.CENTER
      : opts.align === "right"
      ? AlignmentType.RIGHT
      : AlignmentType.LEFT;
  return new TableCell({
    width: { size: 100 / 1, type: WidthType.AUTO },
    shading: opts.header ? { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [
      new Paragraph({
        alignment,
        children:
          content.length > 0
            ? content.map((c) =>
                c instanceof TextRun
                  ? opts.header
                    ? new TextRun({ ...(c as unknown as { options?: object }), text: (c as unknown as { text?: string }).text ?? "", bold: true, color: "0F172A" })
                    : c
                  : c,
              )
            : [new TextRun({ text: "" })],
      }),
    ],
  });
}

function buildTable(tok: Tokens.Table): Table {
  const headerCells = tok.header.map((h, i) =>
    tableCell(inlineRuns(h.tokens), { header: true, align: tok.align?.[i] ?? null }),
  );
  const rows: TableRow[] = [new TableRow({ tableHeader: true, children: headerCells })];
  for (const r of tok.rows) {
    rows.push(
      new TableRow({
        children: r.map((cell, i) =>
          tableCell(inlineRuns(cell.tokens), { align: tok.align?.[i] ?? null }),
        ),
      }),
    );
  }
  const border = { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
    borders: {
      top: border,
      bottom: border,
      left: border,
      right: border,
      insideHorizontal: border,
      insideVertical: border,
    },
  });
}

function tokensToBlocks(tokens: Token[]): DocxBlock[] {
  const out: DocxBlock[] = [];
  for (const tok of tokens) {
    switch (tok.type) {
      case "heading": {
        const h = tok as Tokens.Heading;
        const levelMap: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
          1: HeadingLevel.HEADING_1,
          2: HeadingLevel.HEADING_2,
          3: HeadingLevel.HEADING_3,
          4: HeadingLevel.HEADING_4,
          5: HeadingLevel.HEADING_5,
          6: HeadingLevel.HEADING_6,
        };
        out.push(
          new Paragraph({
            heading: levelMap[h.depth] ?? HeadingLevel.HEADING_3,
            children: inlineRuns(h.tokens),
            keepNext: true,
          }),
        );
        break;
      }
      case "paragraph": {
        const p = tok as Tokens.Paragraph;
        out.push(
          new Paragraph({
            children: inlineRuns(p.tokens),
            spacing: { before: 80, after: 120, line: 300 },
          }),
        );
        break;
      }
      case "blockquote": {
        const bq = tok as Tokens.Blockquote;
        const innerBlocks = tokensToBlocks(bq.tokens);
        for (const b of innerBlocks) {
          if (b instanceof Paragraph) {
            out.push(
              new Paragraph({
                children: (b as unknown as { options?: { children?: ParagraphChild[] } }).options?.children ?? [
                  new TextRun({ text: "" }),
                ],
                indent: { left: 480 },
                border: { left: { color: "CBD5E1", style: BorderStyle.SINGLE, size: 12, space: 12 } },
                shading: { type: ShadingType.CLEAR, color: "auto", fill: "F8FAFC" },
                spacing: { before: 80, after: 80 },
              }),
            );
          } else {
            out.push(b);
          }
        }
        break;
      }
      case "list": {
        const list = tok as Tokens.List;
        for (const item of list.items) {
          out.push(...listItemBlocks(item, !!list.ordered, 0));
        }
        // breathing room after list
        out.push(new Paragraph({ children: [new TextRun({ text: "" })], spacing: { after: 80 } }));
        break;
      }
      case "table": {
        out.push(buildTable(tok as Tokens.Table));
        out.push(new Paragraph({ children: [new TextRun({ text: "" })], spacing: { after: 120 } }));
        break;
      }
      case "code": {
        const c = tok as Tokens.Code;
        const lines = c.text.split("\n");
        for (let i = 0; i < lines.length; i++) {
          out.push(
            new Paragraph({
              children: [new TextRun({ text: lines[i] || " ", font: "Consolas", size: 18, color: "0F172A" })],
              shading: { type: ShadingType.CLEAR, color: "auto", fill: "F8FAFC" },
              spacing: { before: i === 0 ? 80 : 0, after: i === lines.length - 1 ? 120 : 0 },
              indent: { left: 240 },
            }),
          );
        }
        break;
      }
      case "hr": {
        out.push(
          new Paragraph({
            children: [new TextRun({ text: "" })],
            border: { bottom: { color: "E2E8F0", style: BorderStyle.SINGLE, size: 6, space: 1 } },
            spacing: { before: 120, after: 120 },
          }),
        );
        break;
      }
      case "space": {
        // ignore — spacing handled per block
        break;
      }
      case "html": {
        const txt = (tok as Tokens.HTML).text.replace(/<[^>]+>/g, "").trim();
        if (txt) {
          out.push(new Paragraph({ children: [new TextRun({ text: txt })], spacing: { after: 80 } }));
        }
        break;
      }
      default: {
        const anyTok = tok as { tokens?: Token[]; text?: string };
        if (anyTok.tokens) out.push(...tokensToBlocks(anyTok.tokens));
        else if (typeof anyTok.text === "string" && anyTok.text.trim()) {
          out.push(new Paragraph({ children: [new TextRun({ text: anyTok.text })], spacing: { after: 80 } }));
        }
      }
    }
  }
  return out;
}

function markdownToDocxBlocks(markdown: string): DocxBlock[] {
  // gfm-friendly lexer (tables, strikethrough)
  const lexer = new Lexer({ gfm: true });
  const tokens = lexer.lex(markdown);
  return tokensToBlocks(tokens);
}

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
