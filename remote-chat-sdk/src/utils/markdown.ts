import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
});

markdown.enable(["table", "strikethrough"]);

export function renderMarkdown(content: string) {
  const html = markdown.render(content || "");
  return DOMPurify.sanitize(html, {
    ADD_ATTR: ["class"],
    FORBID_TAGS: ["style", "script"],
  });
}
