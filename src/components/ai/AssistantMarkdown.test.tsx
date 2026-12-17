import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AssistantMarkdown from "./AssistantMarkdown";

const render = (content: string) => renderToStaticMarkup(<AssistantMarkdown content={content} />);

describe("AssistantMarkdown", () => {
  it("renders bold text, lists and tables", () => {
    const html = render("**3 people** are absent\n\n- Asha (E1)\n- Bala (E2)\n\n| Status | Count |\n|---|---|\n| Present | 12 |");
    expect(html).toContain("<strong");
    expect(html).toContain("3 people</strong>");
    expect(html).toContain("<ul");
    expect(html).toContain("<li>Asha (E1)</li>");
    expect(html).toContain("<table");
    expect(html).toContain(">Present</td>");
  });

  it("never renders raw HTML from an answer", () => {
    const html = render("<img src=x onerror=alert(1)> **ok** <script>alert(1)</script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;img");
  });

  it("links app paths and https URLs only", () => {
    const html = render("[Leaves](/leaves) [Docs](https://example.com/help) [Bad](javascript:alert(1)) [Other](//evil.example)");
    expect(html).toContain('href="/leaves"');
    expect(html).toContain('href="https://example.com/help"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain('href="//evil.example"');
  });
});
