import type {
  CreateRemoteSessionRequest,
  CreateRemoteSessionResponse,
  RemoteChatRequest,
  RemoteChatResponse,
  RemoteChatStreamEvent,
  UpdateRemoteToolsRequest,
  UpdateRemoteToolsResponse,
} from "../types";

export class RemoteApiClient {
  constructor(private readonly apiBaseUrl: string) {}

  createSession(request: CreateRemoteSessionRequest) {
    return this.post<CreateRemoteSessionResponse>("/api/remote/sessions", request);
  }

  heartbeat(sessionId: string, request: { clientId: string; pageKey: string; toolSnapshotVersion: string }) {
    return this.post<{ status: string; expiresAt: string; shouldRefreshTools: boolean }>(
      `/api/remote/sessions/${sessionId}/heartbeat`,
      request,
    );
  }

  updateTools(sessionId: string, request: UpdateRemoteToolsRequest) {
    return this.put<UpdateRemoteToolsResponse>(`/api/remote/sessions/${sessionId}/tools`, request);
  }

  async sendChat(
    request: RemoteChatRequest,
    handlers?: {
      signal?: AbortSignal;
      onTextDelta?: (delta: string) => void;
      onEvent?: (event: RemoteChatStreamEvent) => void;
    },
  ): Promise<RemoteChatResponse> {
    const response = await fetch(`${this.apiBaseUrl}/api/remote/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: handlers?.signal,
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      throw new Error(await response.text());
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const result = await response.json() as RemoteChatResponse;
      handlers?.onEvent?.({ type: "message", message: result.message });
      handlers?.onTextDelta?.(result.message);

      return result;
    }

    if (response.body) {
      const message = await readUiMessageStream(response.body, handlers?.onTextDelta, handlers?.onEvent);

      return {
        message,
      };
    }

    return {
      message: await response.text(),
    };
  }

  private post<TResult>(path: string, body: unknown) {
    return this.request<TResult>(path, "POST", body);
  }

  private put<TResult>(path: string, body: unknown) {
    return this.request<TResult>(path, "PUT", body);
  }

  private async request<TResult>(path: string, method: "POST" | "PUT", body: unknown) {
    const response = await fetch(`${this.apiBaseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(await response.text());
    }

    return response.json() as Promise<TResult>;
  }
}

async function readUiMessageStream(
  body: ReadableStream<Uint8Array>,
  onTextDelta?: (delta: string) => void,
  onEvent?: (event: RemoteChatStreamEvent) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let message = "";

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split(/\r?\n\r?\n/);
    buffer = chunks.pop() ?? "";

    for (const chunk of chunks) {
      const events = parseUiMessageChunk(chunk);
      for (const event of events) {
        onEvent?.(event);
        const delta = extractEventTextDelta(event);
        if (delta) {
          message += delta;
          onTextDelta?.(delta);
        }
      }
    }
  }

  if (buffer.trim()) {
    const events = parseUiMessageChunk(buffer);
    for (const event of events) {
      onEvent?.(event);
      const delta = extractEventTextDelta(event);
      if (delta) {
        message += delta;
        onTextDelta?.(delta);
      }
    }
  }

  return message;
}

function parseUiMessageChunk(chunk: string) {
  const dataLines = chunk
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim());

  const events: RemoteChatStreamEvent[] = [];

  for (const data of dataLines) {
    if (!data || data === "[DONE]") {
      continue;
    }

    try {
      events.push(JSON.parse(data) as RemoteChatStreamEvent);
    } catch {
      // 兼容纯文本 data 行，避免上游协议升级时丢失可展示文本。
      events.push({
        type: "text-delta",
        delta: data,
      });
    }
  }

  return events;
}

function extractEventTextDelta(event: RemoteChatStreamEvent) {
  if (event.type === "text-delta" && typeof event.delta === "string") {
    return event.delta;
  }

  return "";
}
