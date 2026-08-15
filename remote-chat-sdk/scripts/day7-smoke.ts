/**
 * Day7 smoke test —— 不依赖浏览器和后端，用内存 storage 跑通会话 CRUD。
 * 运行：pnpm --filter @business-template/ai-chat-sdk test:day7
 */
import assert from "node:assert/strict";
import { nextTick } from "vue";
import {
  createMemoryStorage,
  deriveSessionTitle,
  useChatSessions,
} from "../src/composables/useChatSessions";

async function testCreateBecomesActive() {
  const api = useChatSessions({
    storage: createMemoryStorage(),
    persistDebounceMs: 0,
    createId: sequentialId("c"),
    now: sequentialNow(),
  });

  assert.equal(api.sessions.value.length, 1);
  assert.equal(api.sessions.value[0].title, "新对话");

  const created = api.create("第二个会话");
  assert.equal(api.activeSessionId.value, created.id);
  assert.equal(api.sessions.value[0].id, created.id);
  assert.equal(api.sessions.value.length, 2);
}

async function testRenameEmptyFallsBack() {
  const api = useChatSessions({
    storage: createMemoryStorage(),
    persistDebounceMs: 0,
    createId: sequentialId("r"),
  });
  const id = api.activeSessionId.value;
  api.rename(id, "  有名字  ");
  assert.equal(api.activeSession.value?.title, "有名字");
  api.rename(id, "   ");
  assert.equal(api.activeSession.value?.title, "有名字");
}

async function testDeleteActiveSwitchesToRecent() {
  let clock = 1_700_000_000_000;
  const api = useChatSessions({
    storage: createMemoryStorage(),
    persistDebounceMs: 0,
    createId: sequentialId("d"),
    now: () => new Date(clock),
  });

  const first = api.activeSessionId.value;
  clock += 1000;
  const second = api.create("第二").id;
  clock += 1000;
  const third = api.create("第三").id;

  assert.equal(api.activeSessionId.value, third);
  const next = api.remove(third);
  assert.equal(next.id, second);
  assert.equal(api.activeSessionId.value, second);
  assert.equal(api.sessions.value.some((item) => item.id === third), false);
  assert.equal(api.sessions.value.some((item) => item.id === first), true);
}

async function testDeleteLastCreatesFresh() {
  const api = useChatSessions({
    storage: createMemoryStorage(),
    persistDebounceMs: 0,
    createId: sequentialId("l"),
  });
  const only = api.activeSessionId.value;
  const next = api.remove(only);
  assert.notEqual(next.id, only);
  assert.equal(api.sessions.value.length, 1);
  assert.equal(next.title, "新对话");
  assert.equal(api.activeSessionId.value, next.id);
}

async function testPersistAndRestore() {
  const storage = createMemoryStorage();
  const ids = sequentialId("p");
  const first = useChatSessions({
    storage,
    persistDebounceMs: 0,
    createId: ids,
  });
  first.rename(first.activeSessionId.value, "已保存");
  first.create("另一段");
  first.flush();

  const restored = useChatSessions({
    storage,
    persistDebounceMs: 0,
    createId: sequentialId("x"),
  });
  await nextTick();
  assert.equal(restored.sessions.value.length, 2);
  assert.equal(restored.sessions.value.some((item) => item.title === "已保存"), true);
  assert.equal(restored.sessions.value[0].title, "另一段");
}

async function testSwitchUnknownId() {
  const api = useChatSessions({
    storage: createMemoryStorage(),
    persistDebounceMs: 0,
  });
  const current = api.activeSessionId.value;
  assert.equal(api.switchTo("missing"), false);
  assert.equal(api.activeSessionId.value, current);
}

function testDeriveSessionTitle() {
  assert.equal(deriveSessionTitle([]), null);
  assert.equal(
    deriveSessionTitle([
      {
        role: "user",
        parts: [{ type: "text", text: "帮我看看登录接口怎么设计" }],
      },
    ]),
    "帮我看看登录接口怎么设计",
  );
  assert.equal(
    deriveSessionTitle([
      {
        role: "user",
        parts: [{ type: "text", text: "这是一段非常长的用户输入用来测试标题截断是否生效了" }],
      },
    ]),
    "这是一段非常长的用户输入用来测试标题截断是否生效…",
  );
}

function sequentialId(prefix: string) {
  let n = 0;
  return () => `${prefix}-${++n}`;
}

function sequentialNow() {
  let t = 1_700_000_000_000;
  return () => new Date((t += 1000));
}

async function main() {
  await testCreateBecomesActive();
  await testRenameEmptyFallsBack();
  await testDeleteActiveSwitchesToRecent();
  await testDeleteLastCreatesFresh();
  await testPersistAndRestore();
  await testSwitchUnknownId();
  testDeriveSessionTitle();
  console.log("day7 smoke: ok");
}

void main();
