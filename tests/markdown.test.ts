import { describe, expect, it } from "vitest";
import { markdownToHtml } from "@/lib/markdown";

describe("markdownToHtml", () => {
  it("renders H2/H3 with slugified ids matching the TOC extractor", () => {
    const html = markdownToHtml("## First Section\n\n### Sub Point\n");
    expect(html).toContain('<h2 id="first-section">First Section</h2>');
    expect(html).toContain('<h3 id="sub-point">Sub Point</h3>');
  });
  it("renders paragraphs, bold and italic", () => {
    const html = markdownToHtml("Hello **bold** and *italic* world.\n");
    expect(html).toContain("<p>Hello <strong>bold</strong> and <em>italic</em> world.</p>");
  });
  it("renders links with safe attributes", () => {
    const html = markdownToHtml("See [Example](https://example.com) for details.\n");
    expect(html).toContain(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">Example</a>',
    );
  });
  it("renders unordered and ordered lists", () => {
    const html = markdownToHtml("- one\n- two\n\n1. first\n2. second\n");
    expect(html).toContain("<ul>");
    expect(html).toContain("<li>one</li>");
    expect(html).toContain("<ol>");
    expect(html).toContain("<li>first</li>");
  });
  it("escapes raw HTML instead of passing it through", () => {
    const html = markdownToHtml('<script>alert("x")</script>\n');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
  it("renders blockquotes", () => {
    const html = markdownToHtml("> A quoted line.\n");
    expect(html).toContain("<blockquote>A quoted line.</blockquote>");
  });
});
