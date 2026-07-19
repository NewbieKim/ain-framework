import type {
  RemoteAgentToolDefinition,
  RemoteAgentToolResult,
} from "./types";

export function formatRemoteToolsForPrompt(tools: RemoteAgentToolDefinition[]) {
  if (!tools.length) {
    return "当前页面暂无可用工具。";
  }

  return tools
    .map((tool) => `- ${tool.name}：${tool.description}（${tool.permission}/${tool.riskLevel}）`)
    .join("\n");
}

export function formatRemoteToolResults(toolResults: RemoteAgentToolResult[]) {
  if (!toolResults.length) {
    return "没有工具结果。";
  }

  return toolResults
    .map((result) => {
      if (result.status !== "success") {
        return `- ${result.toolName} 调用失败：${result.error?.message ?? result.status}`;
      }

      return `- ${result.toolName}：${JSON.stringify(result.result)}`;
    })
    .join("\n");
}
