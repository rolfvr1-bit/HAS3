import {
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
import { Lexer } from "marked";
import type { Token, Tokens } from "marked";

export type DocxBlock = Paragraph | Table;

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function inlineRuns(
  tokens: Token[] | undefined,
  opts: { bold?: boolean; italics?: boolean; strike?: boolean; code?: boolean } = {},
): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  if (!tokens) return out;
  for (const t of tokens) {
    switch (t.type) {
      case "text": {
        const tt = t as Tokens.Text;
        if (tt.tokens && tt.tokens.length) {
          out.push(...inlineRuns(tt.tokens, opts));
        } else {
          out.push(
            new TextRun({
              text: decodeEntities(tt.text),
              bold: opts.bold,
              italics: opts.italics,
              strike: opts.strike,
              font: opts.code ? "Consolas" : undefined,
              size: opts.code ? 20 : undefined,
              color: opts.code ? "0F172A" : undefined,
              shading: opts.code
                ? { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" }
                : undefined,
            }),
          );
        }
        break;
      }
      case "strong":
        out.push(...inlineRuns((t as Tokens.Strong).tokens, { ...opts, bold: true }));
        break;
      case "em":
        out.push(...inlineRuns((t as Tokens.Em).tokens, { ...opts, italics: true }));
        break;
      case "del":
        out.push(...inlineRuns((t as Tokens.Del).tokens, { ...opts, strike: true }));
        break;
      case "codespan":
        out.push(
          new TextRun({
            text: decodeEntities((t as Tokens.Codespan).text),
            font: "Consolas",
            size: 20,
            color: "0F172A",
            shading: { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" },
          }),
        );
        break;
      case "link": {
        const lk = t as Tokens.Link;
        const linkChildren = inlineRuns(lk.tokens, { ...opts });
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
      case "br":
        out.push(new TextRun({ break: 1 }));
        break;
      case "image": {
        const im = t as Tokens.Image;
        out.push(new TextRun({ text: `[${im.text || im.href}]`, italics: true, color: "64748B" }));
        break;
      }
      case "html": {
        const text = (t as Tokens.HTML).text.replace(/<[^>]+>/g, "");
        if (text.trim()) out.push(new TextRun({ text, ...opts }));
        break;
      }
      case "escape":
        out.push(new TextRun({ text: (t as Tokens.Escape).text, ...opts }));
        break;
      default: {
        const anyTok = t as { text?: string; tokens?: Token[] };
        if (anyTok.tokens) out.push(...inlineRuns(anyTok.tokens, opts));
        else if (typeof anyTok.text === "string")
          out.push(new TextRun({ text: decodeEntities(anyTok.text), ...opts }));
      }
    }
  }
  return out;
}

function listItemBlocks(item: Tokens.ListItem, ordered: boolean, depth: number): Paragraph[] {
  const out: Paragraph[] = [];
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

function tableCell(
  content: ParagraphChild[],
  opts: { header?: boolean; align?: "left" | "center" | "right" | null } = {},
): TableCell {
  const alignment =
    opts.align === "center"
      ? AlignmentType.CENTER
      : opts.align === "right"
        ? AlignmentType.RIGHT
        : AlignmentType.LEFT;
  return new TableCell({
    width: { size: 100 / 1, type: WidthType.AUTO },
    shading: opts.header
      ? { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" }
      : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [
      new Paragraph({
        alignment,
        children:
          content.length > 0
            ? content.map((c) =>
                c instanceof TextRun
                  ? opts.header
                    ? new TextRun({
                        ...(c as unknown as { options?: object }),
                        text: (c as unknown as { text?: string }).text ?? "",
                        bold: true,
                        color: "0F172A",
                      })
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
                children:
                  (b as unknown as { options?: { children?: ParagraphChild[] } }).options
                    ?.children ?? [new TextRun({ text: "" })],
                indent: { left: 480 },
                border: {
                  left: { color: "CBD5E1", style: BorderStyle.SINGLE, size: 12, space: 12 },
                },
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
              children: [
                new TextRun({ text: lines[i] || " ", font: "Consolas", size: 18, color: "0F172A" }),
              ],
              shading: { type: ShadingType.CLEAR, color: "auto", fill: "F8FAFC" },
              spacing: {
                before: i === 0 ? 80 : 0,
                after: i === lines.length - 1 ? 120 : 0,
              },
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
      case "space":
        break;
      case "html": {
        const txt = (tok as Tokens.HTML).text.replace(/<[^>]+>/g, "").trim();
        if (txt) {
          out.push(
            new Paragraph({ children: [new TextRun({ text: txt })], spacing: { after: 80 } }),
          );
        }
        break;
      }
      default: {
        const anyTok = tok as { tokens?: Token[]; text?: string };
        if (anyTok.tokens) out.push(...tokensToBlocks(anyTok.tokens));
        else if (typeof anyTok.text === "string" && anyTok.text.trim()) {
          out.push(
            new Paragraph({
              children: [new TextRun({ text: anyTok.text })],
              spacing: { after: 80 },
            }),
          );
        }
      }
    }
  }
  return out;
}

export function markdownToDocxBlocks(markdown: string): DocxBlock[] {
  const lexer = new Lexer({ gfm: true });
  const tokens = lexer.lex(markdown);
  return tokensToBlocks(tokens);
}
