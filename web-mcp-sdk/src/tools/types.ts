// 定义 RemoteTool 的类型，包括工具定义、调用请求、结果、处理函数、上下文、注册工具、快照。
// 核心作用是给「远程工具调用」功能做类型约束

import type { JsonRpcError } from "../protocol/types.js";

export type RemotePermissionLevel = "read" | "write" | "dangerous";
export type RemoteRiskLevel = "low" | "medium" | "high";

// 工具输入格式（JSON Schema），描述工具参数的结构和约束
export type RemoteToolInputSchema = {
  type: "object";
  properties?: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
};

export interface RemoteToolDefinition {
  name: string;
  description: string;
  inputSchema: RemoteToolInputSchema;
  permission: RemotePermissionLevel;
  riskLevel: RemoteRiskLevel;
  pageKey?: string;
}

export interface RemoteToolCallRequest<TArguments = Record<string, unknown>> {
  requestId: string;
  toolName: string;
  arguments?: TArguments;
  confirmationId?: string;
}

export interface RemoteToolCallResult<TResult = unknown> {
  requestId: string;
  toolName: string;
  status: "success" | "error" | "confirmation_required";
  result?: TResult;
  error?: JsonRpcError;
}

export type RemoteToolHandler<TArguments = Record<string, unknown>, TResult = unknown> = (
  args: TArguments,
  context: RemoteToolHandlerContext,
) => Promise<TResult> | TResult;

export interface RemoteToolHandlerContext {
  requestId: string;
  toolName: string;
  pageKey?: string;
}

// 注册后的工具，包含处理函数,代表一个已注册、可直接调用的完整远程工具
export interface RegisteredRemoteTool<
  TArguments = Record<string, unknown>,
  TResult = unknown,
> extends RemoteToolDefinition {
  handler: RemoteToolHandler<TArguments, TResult>;
}

// 工具快照，记录页面级工具列表的版本信息，用于版本控制和缓存管理
export interface RemoteToolSnapshot {
  pageKey: string;
  tools: RemoteToolDefinition[];
  updatedAt: string;
  version: string;
}
