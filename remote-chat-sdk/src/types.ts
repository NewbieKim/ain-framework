import type {
  RemoteToolCallResult,
  RemoteToolDefinition,
  RemoteToolSnapshot,
  WebMcpClient,
} from "@ain-framework/web-mcp-sdk";

export type RemoteConnectionStatus =
  | "idle"
  | "creatingSession"
  | "connected"
  | "reconnecting"
  | "expired"
  | "offline"
  | "unauthorized"
  | "error";

export type RemoteMessageRole = "user" | "assistant" | "system" | "tool" | "error";
export type RemoteMessageStatus = "pending" | "streaming" | "complete" | "error" | "stop";
export type RemoteToolCallStatus =
  | "pending"
  | "running"
  | "confirmation_required"
  | "completed"
  | "failed"
  | "cancelled";

export interface RemoteMessageToolCall {
  id: string;
  name: string;
  arguments?: Record<string, unknown> | string;
  summary?: string;
  status: RemoteToolCallStatus;
  result?: unknown;
  error?: string;
}

export interface RemotePageContext {
  pageKey: string;
  pageTitle: string;
  routeName?: string;
  path?: string;
  metadata?: Record<string, unknown>;
}

export interface RemoteSession {
  sessionId: string;
  status: "active" | "expired" | "offline" | "revoked";
  expiresAt: string;
  connectionStatus: RemoteConnectionStatus;
}

export interface RemoteMessageViewModel {
  id: string;
  role: RemoteMessageRole;
  content: string;
  createdAt: string;
  status: RemoteMessageStatus;
  displayName?: string;
  avatar?: string;
  reasoning?: string;
  toolCalls?: RemoteMessageToolCall[];
  tags?: string[];
}

export interface RemoteConfirmationState {
  requestId: string;
  toolName: string;
  summary: string;
  expiresAt: string;
}

export interface RemoteProviderProps {
  apiBaseUrl: string;
  clientId?: string;
  pageContextProvider: () => RemotePageContext;
  toolClient: WebMcpClient;
}

export interface RemoteChatRequest {
  sessionId: string;
  message: string;
  pageContext: RemotePageContext;
  toolSnapshot: RemoteToolSnapshot;
  toolResults: RemoteToolCallResult[];
}

export interface RemoteChatResponse {
  message: string;
}

export interface RemoteChatStreamEvent {
  type?: string;
  delta?: string;
  [key: string]: unknown;
}

export type RemoteChatLifecycleStatus = "idle" | "streaming" | "done" | "error" | "stopped";

export interface CreateRemoteSessionRequest {
  clientId: string;
  pageKey: string;
  pageTitle: string;
  toolSnapshot: RemoteToolSnapshot;
}

export interface CreateRemoteSessionResponse extends RemoteSession {}

export interface UpdateRemoteToolsRequest {
  toolSnapshot: RemoteToolSnapshot;
}

export interface UpdateRemoteToolsResponse {
  acceptedCount: number;
  rejectedTools: Array<{
    toolName: string;
    reason: string;
  }>;
}

export interface LocalToolExecutionPlan {
  tools: RemoteToolDefinition[];
  results: RemoteToolCallResult[];
}
