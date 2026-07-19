import { createJsonRpcError } from "../protocol/types.js";
import type {
  RegisteredRemoteTool,
  RemoteToolCallResult,
  RemoteToolDefinition,
  RemoteToolSnapshot,
} from "./types.js";
// RemoteToolRegistry 类, 用于管理工具注册、反注册和工具列表
export class RemoteToolRegistry {
  private readonly tools = new Map<string, RegisteredRemoteTool>();

  register(tool: RegisteredRemoteTool): () => void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Remote tool already registered: ${tool.name}`);
    }

    this.tools.set(tool.name, tool);

    return () => {
      this.unregister(tool.name);
    };
  }

  unregister(toolName: string) {
    this.tools.delete(toolName);
  }

  clearPageTools(pageKey: string) {
    for (const [name, tool] of this.tools.entries()) {
      if (tool.pageKey === pageKey) {
        this.tools.delete(name);
      }
    }
  }
  // 获取工具列表
  listTools(pageKey?: string): RemoteToolDefinition[] {
    return Array.from(this.tools.values())
      .filter((tool) => !pageKey || !tool.pageKey || tool.pageKey === pageKey)
      .map(({ handler: _handler, ...definition }) => definition);
  }
  // 创建工具快照
  createSnapshot(pageKey: string): RemoteToolSnapshot {
    const tools = this.listTools(pageKey);
    // 创建工具快照, 返回工具列表、更新时间、版本
    return {
      pageKey,
      tools,
      updatedAt: new Date().toISOString(),
      version: `${pageKey}-${tools.length}-${Date.now()}`,
    };
  }
  // 调用工具
  async callTool(
    requestId: string,
    toolName: string,
    args: Record<string, unknown> = {},
  ): Promise<RemoteToolCallResult> {
    const tool = this.tools.get(toolName);

    if (!tool) {
      return {
        requestId,
        toolName,
        status: "error",
        error: createJsonRpcError("REMOTE_TOOL_NOT_FOUND", `工具不存在：${toolName}`),
      };
    }

    const validationError = validateObjectSchema(tool.inputSchema, args);
    if (validationError) {
      return {
        requestId,
        toolName,
        status: "error",
        error: createJsonRpcError("REMOTE_TOOL_ARGUMENT_INVALID", validationError),
      };
    }

    if (tool.permission !== "read") {
      return {
        requestId,
        toolName,
        status: "confirmation_required",
        error: createJsonRpcError("REMOTE_CONFIRMATION_REQUIRED", "该工具需要用户确认后才能执行"),
      };
    }

    try {
      const result = await tool.handler(args, {
        requestId,
        toolName,
        pageKey: tool.pageKey,
      });

      return {
        requestId,
        toolName,
        status: "success",
        result,
      };
    } catch (error) {
      return {
        requestId,
        toolName,
        status: "error",
        error: createJsonRpcError(
          "REMOTE_INTERNAL_ERROR",
          error instanceof Error ? error.message : String(error),
        ),
      };
    }
  }
}

// 验证工具参数
function validateObjectSchema(
  schema: RemoteToolDefinition["inputSchema"],
  args: Record<string, unknown>,
) {
  if (schema.type !== "object" || typeof args !== "object" || args === null || Array.isArray(args)) {
    return "工具参数必须是 object";
  }

  for (const key of schema.required ?? []) {
    if (!(key in args)) {
      return `缺少必填参数：${key}`;
    }
  }

  if (schema.additionalProperties === false && schema.properties) {
    const allowedKeys = new Set(Object.keys(schema.properties));
    const unknownKey = Object.keys(args).find((key) => !allowedKeys.has(key));

    if (unknownKey) {
      return `存在未声明参数：${unknownKey}`;
    }
  }

  return undefined;
}
