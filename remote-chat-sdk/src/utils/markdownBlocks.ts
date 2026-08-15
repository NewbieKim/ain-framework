/**
 * 把 Markdown 按围栏代码块切开，方便 Vue 的 CodeBlock 接管 ``` 块。
 * 未闭合的最后一块 closed=false，流式时不高亮，避免闪烁。
 */
export type MarkdownBlock =
  | { type: "markdown"; text: string }
  | { type: "code"; lang: string; code: string; closed: boolean };

export function splitMarkdownBlocks(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const lines = (source ?? "").split("\n");
  let cursor = 0;
  let markdownLines: string[] = [];

  const flushMarkdown = () => {
    if (markdownLines.length === 0) return;
    blocks.push({ type: "markdown", text: markdownLines.join("\n") });
    markdownLines = [];
  };

  while (cursor < lines.length) {
    const open = lines[cursor].match(/^(`{3,})(.*)$/);
    if (!open) {
      markdownLines.push(lines[cursor]);
      cursor += 1;
      continue;
    }

    flushMarkdown();
    const ticks = open[1];
    const lang = open[2].trim().split(/\s+/)[0] ?? "";
    cursor += 1;
    const body: string[] = [];
    let closed = false;
    while (cursor < lines.length) {
      const line = lines[cursor];
      if (line.startsWith(ticks) && line.slice(ticks.length).trim() === "") {
        closed = true;
        cursor += 1;
        break;
      }
      body.push(line);
      cursor += 1;
    }
    blocks.push({ type: "code", lang, code: body.join("\n"), closed });
  }

  flushMarkdown();
  return blocks.length > 0 ? blocks : [{ type: "markdown", text: "" }];
}

export function extractMessageText(
  message: { parts?: ReadonlyArray<{ type: string; text?: string }> },
): string {
  return (message.parts ?? [])
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("\n")
    .trim();
}
