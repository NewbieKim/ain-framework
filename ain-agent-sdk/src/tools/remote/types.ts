export interface RemoteAgentToolDefinition {
  name: string;
  description: string;
  permission: "read" | "write" | "dangerous";
  riskLevel: "low" | "medium" | "high";
}

export interface RemoteAgentToolResult {
  requestId: string;
  toolName: string;
  status: "success" | "error" | "confirmation_required";
  result?: unknown;
  error?: {
    code: string;
    message: string;
  };
}

export interface RemoteAgentPageContext {
  pageKey: string;
  pageTitle: string;
  routeName?: string;
  path?: string;
  metadata?: Record<string, unknown>;
}

export interface RemoteControlInput {
  message: string;
  sessionId: string;
  pageContext: RemoteAgentPageContext;
  tools: RemoteAgentToolDefinition[];
  toolResults: RemoteAgentToolResult[];
}
