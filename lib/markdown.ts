/**
 * Minimal, safe Markdown renderer for article bodies.
 *
 * Phase 1 scope: headings (H2/H3), paragraphs, bold/italic, inline links,
 * unordered/ordered lists, blockquotes, and horizontal rules. Raw HTML in
 * the source is escaped, never passed through — article content is
 * rendered, not executed. Heading IDs match lib/seo.ts extractToc so the
 * table of contents anchors line up.
 */
import { slugify } from "./seo";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Inline formatting: bold, italic, code, links. Input must already be HTML-escaped. */
function renderInline(escaped: string): string {
  let out = escaped;
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (match, text, url) => {
    const safeUrl = encodeURI(url as string);
    return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  });
  return out;
}

export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      html.push(`<p>${renderInline(paragraph.join(" "))}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === "") {
      flushParagraph();
      closeList();
      continue;
    }
    const h2 = line.match(/^##\s+(.+)$/);
    const h3 = line.match(/^###\s+(.+)$/);
    if (h2 || h3) {
      flushParagraph();
      closeList();
      const level = h2 ? 2 : 3;
      const text = (h2 ?? h3)![1];
      const id = slugify(text.replace(/[*`\[\]()]/g, ""));
      html.push(`<h${level} id="${id}">${renderInline(escapeHtml(text))}</h${level}>`);
      continue;
    }
    if (/^---+$/.test(line)) {
      flushParagraph();
      closeList();
      html.push("<hr />");
      continue;
    }
    const quote = line.match(/^>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      closeList();
      html.push(`<blockquote>${renderInline(escapeHtml(quote[1]))}</blockquote>`);
      continue;
    }
    const ulItem = line.match(/^[-*]\s+(.+)$/);
    const olItem = line.match(/^\d+[.)]\s+(.+)$/);
    if (ulItem || olItem) {
      flushParagraph();
      const type = ulItem ? "ul" : "ol";
      if (listType !== type) {
        closeList();
        listType = type;
        html.push(`<${type}>`);
      }
      const text = (ulItem ?? olItem)![1];
      html.push(`<li>${renderInline(escapeHtml(text))}</li>`);
      continue;
    }
    closeList();
    paragraph.push(escapeHtml(line));
  }
  flushParagraph();
  closeList();
  return html.join("\n");
}
