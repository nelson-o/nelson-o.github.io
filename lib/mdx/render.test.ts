import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { renderMdx, renderMdxWithHeadings } from "@/lib/mdx/render";
import { getArticleTableLabel } from "@/lib/i18n-article-table";
import { getCodeBlockCopy } from "@/lib/i18n-code-block";

describe("renderMdx", () => {
  for (const locale of ["en", "zh-tw", "zh-cn", "ja"] as const) {
    it(`${locale}: labels multiple/empty fences and preserves whitespace without JavaScript`, async () => {
      const text = "  first\tline  \n\n" + "long_".repeat(200) + "\n";
      const { Content } = await renderMdxWithHeadings(
        "Inline `unchanged`\n\n```custom-lang\n" + text + "```\n\n```\n```\n\n```ts\n```\n\n```txt\nplain\n```", undefined, locale,
      );
      const markup = renderToStaticMarkup(React.createElement(Content));
      expect(markup).toContain('<code class="language-custom-lang">' + text + '</code>');
      expect(markup).toContain("custom-lang</span>");
      expect(markup).toContain("ts</span>");
      expect(markup).toContain(getCodeBlockCopy(locale).plain);
      expect(markup).toContain(getCodeBlockCopy(locale).copy);
      expect(markup.match(/data-code-block=""/g)).toHaveLength(4);
      expect(markup.match(/hidden=""/g)).toHaveLength(4);
      expect(markup).toContain("Inline <code>unchanged</code>");
      expect(markup).toContain(`<pre tabindex="0" role="group" aria-label="${getCodeBlockCopy(locale).plain}"><code></code></pre>`);
    });
  }

  it("routes mermaid code fences through the mermaid renderer", async () => {
    const Content = await renderMdx(`\`\`\`mermaid
flowchart TD
  A["Spec Draft"] --> B["Human Review"]
\`\`\``);

    const markup = renderToStaticMarkup(React.createElement(Content));

    expect(markup).toContain('data-mermaid-chart="true"');
    expect(markup).toContain("flowchart TD");
  });

  it("keeps non-mermaid code fences as code blocks", async () => {
    const Content = await renderMdx(`\`\`\`ts
const answer = 42;
\`\`\``);

    const markup = renderToStaticMarkup(React.createElement(Content));

    expect(markup).toContain('<pre tabindex="0" role="group" aria-label="ts">');
    expect(markup).toContain('class="language-ts"');
    expect(markup).toContain("const answer = 42;");
    expect(markup).not.toContain('data-mermaid-chart="true"');
  });

  for (const locale of ["en", "zh-tw", "zh-cn", "ja"] as const) it(`${locale}: names keyboard-scrollable tables without changing native semantics`, async () => {
    const { Content } = await renderMdxWithHeadings(`| Header | Value |
| --- | --- |
| Alpha | [Beta](/en/) |`, undefined, locale);

    const markup = renderToStaticMarkup(React.createElement(Content));

    expect(markup).toContain(`role="region" aria-label="${getArticleTableLabel(locale)}" tabindex="0"><table>`);
    expect(markup).toContain('<th>Header</th>');
    expect(markup).toContain('<a href="/en/">Beta</a>');
    expect(markup).toContain("<thead>");
    expect(markup).toContain("<tbody>");
  });
});


describe("article heading anchors", () => {
  it("uses one ordered source for formatted, linked and CJK heading text", async () => {
    const { Content, headings } = await renderMdxWithHeadings(
      "## Build **systems** with `code` and [links](/en/)\n\n### 交付與 CI：実践\n\n## Café & delivery!",
      "連結至章節",
    );
    expect(headings).toEqual([
      { id: "article-build-systems-with-code-and-links", text: "Build systems with code and links", depth: 2 },
      { id: "article-交付與-ci実践", text: "交付與 CI：実践", depth: 3 },
      { id: "article-café-delivery", text: "Café & delivery!", depth: 2 },
    ]);
    const markup = renderToStaticMarkup(React.createElement(Content));
    for (const { id } of headings) expect(markup).toContain(`id="${id}" tabindex="-1"`);
    expect(markup).toContain('aria-label="連結至章節: 交付與 CI：実践"');
    expect(markup).toContain('<a href="/en/">links</a>');
    expect(markup).not.toContain('<a href="#article-build-systems-with-code-and-links"><a');
  });

  it("makes duplicate and empty slugs unique without colliding with suffix titles", async () => {
    const source = "## Repeat\n\n## Repeat\n\n### Repeat-2\n\n## !!!\n\n## ???";
    const { headings } = await renderMdxWithHeadings(source);
    expect(headings.map(({ id }) => id)).toEqual([
      "article-repeat", "article-repeat-2", "article-repeat-2-2", "article-section", "article-section-2",
    ]);
    expect((await renderMdxWithHeadings(source)).headings).toEqual(headings);
  });

  it("ignores code-fence headings and excludes h1 and h4 from the TOC", async () => {
    const { headings } = await renderMdxWithHeadings("# Title\n\n## Section\n\n#### Detail\n\n```md\n## Example\n``` ");
    expect(headings.map(({ text }) => text)).toEqual(["Section"]);
  });
});
