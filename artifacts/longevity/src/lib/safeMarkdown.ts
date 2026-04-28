import { marked } from "marked";
import DOMPurify from "dompurify";

/**
 * Synchronously parse markdown and return a sanitized HTML string that is safe
 * to inject via `dangerouslySetInnerHTML` or to drop into a transient DOM node
 * (e.g. for html2canvas capture during PDF export).
 *
 * Why this matters: report markdown is generated from AI output and from
 * patient-uploaded documents. Without sanitization, malicious HTML or inline
 * event handlers (`onclick`, `onerror`, etc.) inside that content could be
 * injected into the page and execute. DOMPurify strips anything outside the
 * standard HTML allowlist while preserving all the formatting we actually
 * render (headings, lists, tables, links, code, blockquotes).
 */
export function renderSafeMarkdown(md: string): string {
  const rawHtml = marked.parse(md, { async: false }) as string;
  return DOMPurify.sanitize(rawHtml, { USE_PROFILES: { html: true } });
}
