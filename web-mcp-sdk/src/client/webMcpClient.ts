import {
  isJsonRpcResponse,
  type JsonRpcId,
  type JsonRpcMessage,
  type JsonRpcResponse,
} from "../protocol/types.js";
import type { MessageChannelTransport } from "../transport/messageChannelTransport.js";
import type {
  RemoteToolCallRequest,
  RemoteToolCallResult,
  RemoteToolDefinition,
} from "../tools/types.js";

type PendingRequest = {
  resolve: (response: JsonRpcResponse) => void;
  reject: (error: Error) => void;
  timeoutId: ReturnType<typeof globalThis.setTimeout>;
};

// WebMcpClient 类, 用于发送和接收消息
export class WebMcpClient {
  private nextId = 1; // 自增请求 ID，保证每个请求唯一
  private readonly pendingRequests = new Map<JsonRpcId, PendingRequest>(); // 正在等待响应的请求池

  constructor(private readonly transport: MessageChannelTransport) {} // transport 是 MessageChannelTransport 的实例, 用于发送和接收消息

  start() {
    this.transport.onMessage((message) => { // 监听 MessageChannelTransport 的 onMessage 事件
      this.handleMessage(message); // 处理接收到的消息
    });
    this.transport.start(); // 启动 MessageChannelTransport
  }

  async listTools(pageKey?: string): Promise<RemoteToolDefinition[]> {
    const response = await this.request<{ tools: RemoteToolDefinition[] }>("tools/list", {
      pageKey,
    });

    return response.tools;
  }

  callTool(request: RemoteToolCallRequest): Promise<RemoteToolCallResult> {
    return this.request<RemoteToolCallResult>("tools/call", request);
  }

  private request<TResult>(method: string, params?: unknown): Promise<TResult> { // 发送请求, 返回 Promise, 参数是方法名和参数
    const id = this.nextId;
    this.nextId += 1;

    return new Promise<TResult>((resolve, reject) => {
      const timeoutId = globalThis.setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`Web MCP 请求超时：${method}`));
      }, 8000);

      this.pendingRequests.set(id, {
        resolve: (response) => {
          if ("error" in response) {
            reject(new Error(response.error.message));
            return;
          }

          resolve(response.result as TResult);
        },
        reject,
        timeoutId,
      });

      this.transport.send({
        jsonrpc: "2.0",
        id,
        method,
        params,
      });
    });
  }

  private handleMessage(message: JsonRpcMessage) {
    if (!isJsonRpcResponse(message)) {
      return;
    }

    const pending = this.pendingRequests.get(message.id);
    if (!pending) {
      return;
    }

    globalThis.clearTimeout(pending.timeoutId);
    this.pendingRequests.delete(message.id);
    pending.resolve(message);
  }
}
