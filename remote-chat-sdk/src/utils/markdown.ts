/**
 * Markdown 渲染：markdown-it + KaTeX + DOMPurify。
 * 围栏代码块由 splitMarkdownBlocks + CodeBlock 接管，这里只处理剩余 Markdown
 *（含 $inline$ / $$block$$ 公式）。高亮给 CodeBlock 用 highlightCode。
 */
import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import python from "highlight.js/lib/languages/python";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import katex from "katex";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("sh", bash);
hljs.registerLanguage("css", css);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("js", javascript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("python", python);
hljs.registerLanguage("py", python);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("ts", typescript);
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("html", xml);

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
});
md.enable(["table", "strikethrough"]);
md.use(katexPlugin);

export function renderMarkdown(content: string): string {
  const html = md.render(content || "");
  if (typeof window === "undefined") {
    return html;
  }
  return DOMPurify.sanitize(html, {
    ADD_TAGS: [
      "math",
      "annotation",
      "semantics",
      "mrow",
      "mi",
      "mo",
      "mn",
      "svg",
      "path",
      "line",
    ],
    ADD_ATTR: [
      "class",
      "style",
      "aria-hidden",
      "target",
      "rel",
      "viewBox",
      "d",
      "xmlns",
      "width",
      "height",
    ],
    FORBID_TAGS: ["style", "script"],
  });
}

export function highlightCode(code: string, lang = ""): string {
  const source = code ?? "";
  const language = lang.trim().toLowerCase();
  try {
    if (language && hljs.getLanguage(language)) {
      return hljs.highlight(source, { language, ignoreIllegals: true }).value;
    }
    return hljs.highlightAuto(source).value;
  } catch {
    return escapeHtml(source);
  }
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderKatex(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      throwOnError: false,
      displayMode,
      output: "html",
      strict: "ignore",
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

function katexPlugin(markdown: MarkdownIt) {
  markdown.inline.ruler.after("backticks", "math_inline", (state, silent) => {
    if (state.src[state.pos] !== "$" || state.src[state.pos + 1] === "$") {
      return false;
    }
    const start = state.pos + 1;
    let end = start;
    while (end < state.src.length) {
      const ch = state.src[end];
      if (ch === "\\" ) {
        end += 2;
        continue;
      }
      if (ch === "$") break;
      if (ch === "\n") return false;
      end += 1;
    }
    if (end >= state.src.length || end === start) return false;
    if (!silent) {
      const token = state.push("math_inline", "math", 0);
      token.content = state.src.slice(start, end);
      token.markup = "$";
    }
    state.pos = end + 1;
    return true;
  });

  markdown.block.ruler.before("fence", "math_block", (state, startLine, endLine, silent) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const lineEnd = state.eMarks[startLine];
    if (state.src.slice(start, start + 2) !== "$$") return false;

    const afterOpen = state.src.slice(start + 2, lineEnd);
    if (afterOpen.trim().endsWith("$$") && afterOpen.trim().length > 2) {
      if (silent) return true;
      const token = state.push("math_block", "math", 0);
      token.block = true;
      token.markup = "$$";
      token.content = afterOpen.trim().slice(0, -2).trim();
      token.map = [startLine, startLine + 1];
      state.line = startLine + 1;
      return true;
    }

    let next = startLine;
    let found = false;
    let lastLine = "";
    while (next + 1 < endLine) {
      next += 1;
      const pos = state.bMarks[next] + state.tShift[next];
      const max = state.eMarks[next];
      const line = state.src.slice(pos, max);
      if (line.trim().endsWith("$$")) {
        found = true;
        lastLine = line.trim().slice(0, -2);
        break;
      }
    }
    if (!found) return false;
    if (silent) return true;

    const token = state.push("math_block", "math", 0);
    token.block = true;
    token.markup = "$$";
    token.content = [afterOpen, state.getLines(startLine + 1, next, state.tShift[startLine], false), lastLine]
      .join("\n")
      .trim();
    token.map = [startLine, next + 1];
    state.line = next + 1;
    return true;
  });

  markdown.renderer.rules.math_inline = (tokens, idx) =>
    `<span class="chat-katex-inline">${renderKatex(tokens[idx].content, false)}</span>`;
  markdown.renderer.rules.math_block = (tokens, idx) =>
    `<div class="chat-katex-block">${renderKatex(tokens[idx].content, true)}</div>`;
}
