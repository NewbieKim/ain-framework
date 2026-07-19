// 定义 JSON-RPC message、request、response、notification、error code。
// 严格遵循 JSON-RPC 2.0 规范，定义了通信全流程的标准数据结构；


export type JsonRpcId = string | number;

export type JsonRpcErrorCode =
  | "REMOTE_BAD_REQUEST"
  | "REMOTE_UNAUTHORIZED"
  | "REMOTE_SESSION_EXPIRED"
  | "REMOTE_CLIENT_OFFLINE"
  | "REMOTE_TOOL_NOT_FOUND"
  | "REMOTE_TOOL_ARGUMENT_INVALID"
  | "REMOTE_TOOL_TIMEOUT"
  | "REMOTE_CONFIRMATION_REQUIRED"
  | "REMOTE_CONFIRMATION_EXPIRED"
  | "REMOTE_INTERNAL_ERROR";

// 带ID的调用请求，必须包含 jsonrpc:2.0、方法名、ID，可选携带参数，客户端发送给服务端要求返回响应。
export interface JsonRpcRequest<TParams = unknown> {
  jsonrpc: "2.0";
  id: JsonRpcId;
  method: string;
  params?: TParams;
}

// 无 ID 的单向通知，只发不要求响应，服务端收到后无需回复，用于事件推送、状态同步等场景。
export interface JsonRpcNotification<TParams = unknown> {
  jsonrpc: "2.0";
  method: string;
  params?: TParams;
}

export interface JsonRpcError {
  code: JsonRpcErrorCode;
  message: string;
  data?: unknown;
}

export interface JsonRpcSuccessResponse<TResult = unknown> {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result: TResult;
}

export interface JsonRpcErrorResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  error: JsonRpcError;
}

export type JsonRpcResponse<TResult = unknown> =
  | JsonRpcSuccessResponse<TResult>
  | JsonRpcErrorResponse;

export type JsonRpcMessage =
  | JsonRpcRequest
  | JsonRpcNotification
  | JsonRpcResponse;

export function createJsonRpcError(
  code: JsonRpcErrorCode,
  message: string,
  data?: unknown,
): JsonRpcError {
  return {
    code,
    message,
    data,
  };
}

export function isJsonRpcRequest(message: JsonRpcMessage): message is JsonRpcRequest {
  return "id" in message && "method" in message;
}

export function isJsonRpcResponse(message: JsonRpcMessage): message is JsonRpcResponse {
  return "id" in message && ("result" in message || "error" in message);
}
