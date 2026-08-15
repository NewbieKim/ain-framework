/**
 * Day4 smoke test —— 不依赖浏览器和后端，用 Node + tsx 跑通：
 * SSE 帧解析 / 事件归一化 / 流式归约 / mock SSE 整条管线。
 * 运行：pnpm --filter @business-template/ai-chat-sdk test:day4
 */
import assert from "node:assert/strict";
import { parseSseChunk, readSseStream } from "../src/stream/sseParser";
import { normalizeUiMessageEvent } from "../src/stream/protocol";
import { reduceStreamEvent } from "../src/stream/streamReducer";
import { createMockSseRuntime } from "../src/stream/createMockSseRuntime";

function testParseSseChunk() {
  const events = parseSseChunk(
    'data: {"type":"text-delta","delta":"你"}\n\n' +
      'data: {"type":"text-delta","delta":"好"}\n\n',
  );
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], { type: "text-delta", delta: "你" });

  assert.deepEqual(parseSseChunk("data: [DONE]\n\n"), []);
  assert.deepEqual(parseSseChunk("data: 纯文本兜底\n\n"), [
    { type: "text-delta", delta: "纯文本兜底" },
  ]);
}

async function testReadSseStream() {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode('data: {"type":"text-delta","delta":"你"}\n'),
      );
      controller.enqueue(
        encoder.encode('\ndata: {"type":"text-delta","delta":"好"}\n\n'),
      );
      controller.close();
    },
  });

  const received: unknown[] = [];
  await readSseStream(body, (event) => received.push(event));
  assert.equal(received.length, 2);
}

function testNormalizeProtocol() {
  const ctx = { messageId: "m1" };

  assert.deepEqual(
    normalizeUiMessageEvent({ type: "text-delta", delta: "你" }, ctx),
    [{ type: "text-delta", messageId: "m1", delta: "你" }],
  );
  assert.deepEqual(
    normalizeUiMessageEvent(
      { type: "tool-input-start", toolCallId: "t1", toolName: "search" },
      ctx,
    ),
    [
      {
        type: "tool-call-start",
        messageId: "m1",
        toolCallId: "t1",
        toolName: "search",
        args: "",
      },
    ],
  );
  assert.deepEqual(
    normalizeUiMessageEvent(
      { type: "tool-input-delta", toolCallId: "t1", inputTextDelta: '{"q":"x"}' },
      ctx,
    ),
    [{ type: "tool-call-update", toolCallId: "t1", args: '{"q":"x"}' }],
  );
  assert.deepEqual(
    normalizeUiMessageEvent(
      { type: "tool-output-available", toolCallId: "t1", output: { hits: 1 } },
      ctx,
    ),
    [{ type: "tool-call-result", toolCallId: "t1", result: { hits: 1 } }],
  );
  assert.deepEqual(
    normalizeUiMessageEvent({ type: "finish", finishReason: "stop" }, ctx),
    [{ type: "done", messageId: "m1" }],
  );

  // AG-UI 风格事件自带 messageId，直接透传，不覆盖。
  assert.deepEqual(
    normalizeUiMessageEvent(
      { type: "text-delta", messageId: "m9", delta: "AG-UI" },
      { messageId: "other" },
    ),
    [{ type: "text-delta", messageId: "m9", delta: "AG-UI" }],
  );
}

function testReduceStreamEvent() {
  let messages = reduceStreamEvent([], {
    type: "text-delta",
    messageId: "m1",
    delta: "你",
  });
  assert.equal(messages.length, 1);
  const textPart = messages[0].parts.find(
    (part) => part.type === "text",
  ) as { text?: string; state?: string } | undefined;
  assert.equal(textPart?.text, "你");
  assert.equal(textPart?.state, "streaming");

  messages = reduceStreamEvent(messages, {
    type: "tool-call-start",
    messageId: "m1",
    toolCallId: "t1",
    toolName: "search",
    args: "",
  });
  messages = reduceStreamEvent(messages, {
    type: "tool-call-update",
    toolCallId: "t1",
    args: '{"q":"x"}',
  });
  messages = reduceStreamEvent(messages, {
    type: "tool-call-result",
    toolCallId: "t1",
    result: { hits: 1 },
  });
  const toolPart = messages[0].parts.find(
    (part) => part.type === "dynamic-tool",
  ) as { state?: string; output?: unknown } | undefined;
  assert.equal(toolPart?.state, "output-available");
  assert.deepEqual(toolPart?.output, { hits: 1 });

  messages = reduceStreamEvent(messages, {
    type: "done",
    messageId: "m1",
  });
  const doneTextPart = messages[0].parts.find(
    (part) => part.type === "text",
  ) as { state?: string } | undefined;
  assert.equal(doneTextPart?.state, "done");
}

async function testMockSseRuntime() {
  const runtime = createMockSseRuntime({ frameDelayMs: 1 });
  const sendPromise = (runtime.send as unknown as (
    text: string,
  ) => Promise<void>)("你好");
  await sendPromise;

  assert.equal(runtime.status.value, "ready");
  const last = runtime.messages.value[runtime.messages.value.length - 1];
  assert.equal(last.role, "assistant");

  const textPart = last.parts.find(
    (part) => part.type === "text",
  ) as { state?: string } | undefined;
  assert.equal(textPart?.state, "done");

  const toolPart = last.parts.find(
    (part) => part.type === "dynamic-tool",
  ) as { state?: string } | undefined;
  assert.equal(toolPart?.state, "output-available");
}

async function main() {
  testParseSseChunk();
  await testReadSseStream();
  testNormalizeProtocol();
  testReduceStreamEvent();
  await testMockSseRuntime();
  console.log("Day4 smoke OK: sse -> protocol -> reducer -> mock runtime");
}

void main();
