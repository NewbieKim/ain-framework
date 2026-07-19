import { formatRemoteToolResults, formatRemoteToolsForPrompt } from "@/tools/remote/adapter";
import type { RemoteControlInput } from "@/tools/remote/types";

export async function runRemoteControlWorkflow(input: RemoteControlInput) {
  const successfulResults = input.toolResults.filter((result) => result.status === "success");

  if (!input.tools.length) {
    return `当前页面「${input.pageContext.pageTitle}」暂无可用操作。我可以继续回答普通问题，但无法读取页面状态。`;
  }

  if (!successfulResults.length) {
    return [
      `当前页面「${input.pageContext.pageTitle}」有可用工具，但本次没有拿到可用结果。`,
      "请确认页面已加载完成，或稍后重试。",
      "",
      "可用工具：",
      formatRemoteToolsForPrompt(input.tools),
    ].join("\n");
  }

  return [
    `已根据当前页面「${input.pageContext.pageTitle}」的工具结果回答你的问题。`,
    "",
    "页面上下文：",
    `- pageKey：${input.pageContext.pageKey}`,
    input.pageContext.path ? `- path：${input.pageContext.path}` : undefined,
    "",
    "工具结果：",
    formatRemoteToolResults(successfulResults),
  ]
    .filter((line): line is string => typeof line === "string")
    .join("\n");
}
