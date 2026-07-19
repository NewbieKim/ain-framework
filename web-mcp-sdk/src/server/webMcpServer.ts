import {
  createJsonRpcError,
  isJsonRpcRequest,
  type JsonRpcMessage,
  type JsonRpcRequest,
} from "../protocol/types.js";
import type { MessageChannelTransport } from "../transport/messageChannelTransport.js";
import type { RemoteToolRegistry } from "../tools/registry.js";
import type { RemoteToolCallRequest } from "../tools/types.js";

// WebMcpServer 类, 用于处理 WebMcp 请求
export class WebMcpServer {
  constructor(
    private readonly registry: RemoteToolRegistry,
    private readonly transport: MessageChannelTransport,
  ) {}

  start() {
    this.transport.onMessage((message) => {
      void this.handleMessage(message);
    });
    this.transport.start();
  }

  private async handleMessage(message: JsonRpcMessage) {
    if (!isJsonRpcRequest(message)) {
      return;
    }

    const response = await this.handleRequest(message);
    this.transport.send(response);
  }

  // list和call的调用场景分别是：页面工具列表和工具调用
  private async handleRequest(request: JsonRpcRequest) {
    if (request.method === "tools/list") { // 处理 tools/list 请求
      const params = request.params as { pageKey?: string } | undefined;

      return {
        jsonrpc: "2.0" as const,
        id: request.id,
        result: {
          tools: this.registry.listTools(params?.pageKey),
        },
      };
    }

    if (request.method === "tools/call") { // 处理 tools/call 请求
      const params = request.params as RemoteToolCallRequest | undefined;

      if (!params?.requestId || !params.toolName) {
        return {
          jsonrpc: "2.0" as const,
          id: request.id,
          error: createJsonRpcError("REMOTE_BAD_REQUEST", "缺少 requestId 或 toolName"),
        };
      }

      const result = await this.registry.callTool( // 调用工具
        params.requestId,
        params.toolName,
        params.arguments ?? {},
      );

      return {
        jsonrpc: "2.0" as const,
        id: request.id,
        result,
      };
    }

    return {
      jsonrpc: "2.0" as const,
      id: request.id,
      error: createJsonRpcError("REMOTE_BAD_REQUEST", `不支持的方法：${request.method}`),
    };
  }
}
