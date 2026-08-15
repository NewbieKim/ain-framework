/**
 * SSE 解析器 —— 把 agent-server 的 SSE 字节流切成一个个 JSON 事件。
 * 把 AI 服务返回的 SSE 二进制流 → 解码、拆分、清洗、解析 → 输出一个个标准 JSON 事件。
 *
 * 覆盖两种真实输入：
 * - AI SDK UI message stream（text-start/text-delta/text-end/...）
 * - AG-UI / 自定义协议（data: {"type":"text-delta",...}）
 *
 * 设计要点：
 * - 按空行（\r?\n\r?\n）分块，兼容跨 chunk 拆包的半截 data 行
 * - [DONE] 与空 data 直接跳过
 * - 纯文本 data 兜底转成 text-delta，避免上游升级时丢内容
 */
export interface SseReaderOptions {
  signal?: AbortSignal;
}

/** 解析一段 SSE 文本（可能包含多个事件块），返回原始 JSON 事件数组。
 * // data: 行收集，空行 flush；[DONE] 跳过；纯文本兜底成 text-delta
 */
export function parseSseChunk(chunk: string): unknown[] {
  const events: unknown[] = [];
  const dataLines: string[] = [];

  function flushData() {
    if (dataLines.length === 0) return;
    const data = dataLines.join("\n").trim();
    dataLines.length = 0;
    if (!data || data === "[DONE]") return;

    try {
      events.push(JSON.parse(data));
    } catch {
      // 纯文本兜底：没有 id 的事件由归一化层用当前 messageId 补齐
      events.push({ type: "text-delta", delta: data });
    }
  }

  for (const line of chunk.split(/\r?\n/)) {
    if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trimStart());
    } else if (line.trim() === "") {
      flushData();
    }
    // 其他字段（event:/id:/注释行）本 SDK 不消费，忽略
  }
  flushData();

  return events;
}

/**
 * 异步读取 ReadableStream，按空行边界拆块，每块解析后回调 onEvent。
 * 流结束后把缓冲区内残留的半块也解析掉，避免丢尾事件。
 */
export async function readSseStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: unknown) => void,
  options: SseReaderOptions = {},
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = ""; // 缓冲

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (options.signal?.aborted) break;

      buffer += decoder.decode(value, { stream: true }); // 二进制转字符串，拼接到缓冲区
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? ""; // // 最后一块可能是半截数据，留在缓冲区
      console.log('blocks', blocks)
      for (const block of blocks) {
        for (const event of parseSseChunk(block)) {
          onEvent(event);
        }
      }
    }

    // 流结束后，解析残留的半截数据
    if (buffer.trim()) {
      for (const event of parseSseChunk(buffer)) {
        onEvent(event);
      }
    }
  } finally {
    reader.releaseLock();
  }
}
