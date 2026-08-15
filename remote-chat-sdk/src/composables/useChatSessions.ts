/**
 * useChatSessions —— 会话层 CRUD + localStorage 持久化。
 *
 * 只管会话元信息（id / title / 时间戳），不管消息内容。
 * 消息数组仍由 ChatRuntime 持有；切换会话时业务系统按 sessionId 加载，再调 runtime.setMessages。
 *
 * 这是给业务系统用的 composable，不是给 SessionList 内部偷偷持真相。
 * SessionList 只吃 props、吐事件。
 */
import {
  computed,
  getCurrentInstance,
  onBeforeUnmount,
  ref,
  watch,
  type ComputedRef,
  type Ref,
} from "vue";
import type { ChatSession } from "../types";

export const DEFAULT_SESSION_TITLE = "新对话";
export const DEFAULT_SESSIONS_STORAGE_KEY = "ai-chat-sdk:sessions";

export interface ChatSessionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface UseChatSessionsOptions {
  storageKey?: string;
  storage?: ChatSessionStorage;
  /** 持久化防抖，默认 200ms；测试可设 0 立即写入 */
  persistDebounceMs?: number;
  now?: () => Date;
  createId?: () => string;
}

export interface ChatSessionsApi {
  sessions: Ref<ChatSession[]>;
  activeSessionId: Ref<string>;
  activeSession: ComputedRef<ChatSession | undefined>;
  create: (title?: string) => ChatSession;
  rename: (id: string, title: string) => void;
  /** 删除后返回当前激活会话（删的是当前会话时会切到最近一条；删光则新建空会话） */
  remove: (id: string) => ChatSession;
  switchTo: (id: string) => boolean;
  /** 把会话提到列表顶部（发消息后由业务系统调用） */
  touch: (id?: string) => void;
  flush: () => void;
}

interface PersistedSessions {
  sessions: ChatSession[];
  activeSessionId: string;
}

export function createMemoryStorage(
  initial: Record<string, string> = {},
): ChatSessionStorage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

export function deriveSessionTitle(
  messages: ReadonlyArray<{
    role: string;
    parts: ReadonlyArray<{ type: string; text?: string }>;
  }>,
  maxLen = 24,
): string | null {
  const firstUser = messages.find((message) => message.role === "user");
  if (!firstUser) return null;
  const text = firstUser.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  if (!text) return null;
  const line = text.split(/\n/)[0]?.trim() ?? "";
  if (!line) return null;
  return line.length > maxLen ? `${line.slice(0, maxLen)}…` : line;
}

export function useChatSessions(
  options: UseChatSessionsOptions = {},
): ChatSessionsApi {
  const storageKey = options.storageKey ?? DEFAULT_SESSIONS_STORAGE_KEY;
  const storage = resolveStorage(options.storage);
  const persistDebounceMs = options.persistDebounceMs ?? 200;
  const now = options.now ?? (() => new Date());
  const createId = options.createId ?? genId;

  const restored = readPersisted(storage, storageKey);
  const initial = restored ?? createFreshState(createId, now);

  const sessions = ref<ChatSession[]>(initial.sessions);
  const activeSessionId = ref(initial.activeSessionId);
  const activeSession = computed(() =>
    sessions.value.find((item) => item.id === activeSessionId.value),
  );

  let persistTimer: ReturnType<typeof setTimeout> | undefined;

  function persistNow() {
    try {
      const payload: PersistedSessions = {
        sessions: sessions.value,
        activeSessionId: activeSessionId.value,
      };
      storage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // 隐私模式等：元信息只活在内存里
    }
  }

  function schedulePersist() {
    if (persistDebounceMs <= 0) {
      persistNow();
      return;
    }
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(persistNow, persistDebounceMs);
  }

  watch([sessions, activeSessionId], schedulePersist, { deep: true });

  function create(title = DEFAULT_SESSION_TITLE): ChatSession {
    const timestamp = now().toISOString();
    const session: ChatSession = {
      id: createId(),
      title,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    sessions.value = sortByUpdatedAt([session, ...sessions.value]);
    activeSessionId.value = session.id;
    return session;
  }

  function rename(id: string, title: string): void {
    const nextTitle = title.trim();
    sessions.value = sessions.value.map((session) => {
      if (session.id !== id) return session;
      return {
        ...session,
        title: nextTitle || session.title,
        updatedAt: now().toISOString(),
      };
    });
  }

  function remove(id: string): ChatSession {
    const existed = sessions.value.some((session) => session.id === id);
    if (!existed) {
      return activeSession.value ?? create();
    }

    const wasActive = activeSessionId.value === id;
    const remaining = sessions.value.filter((session) => session.id !== id);

    if (remaining.length === 0) {
      sessions.value = [];
      return create();
    }

    sessions.value = remaining;
    if (wasActive) {
      activeSessionId.value = remaining[0].id;
    }
    return sessions.value.find((session) => session.id === activeSessionId.value)!;
  }

  function switchTo(id: string): boolean {
    if (!sessions.value.some((session) => session.id === id)) return false;
    activeSessionId.value = id;
    return true;
  }

  function touch(id?: string): void {
    const targetId = id ?? activeSessionId.value;
    const timestamp = now().toISOString();
    sessions.value = sortByUpdatedAt(
      sessions.value.map((session) =>
        session.id === targetId ? { ...session, updatedAt: timestamp } : session,
      ),
    );
  }

  function flush() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = undefined;
    }
    persistNow();
  }

  if (typeof window !== "undefined") {
    window.addEventListener("beforeunload", persistNow);
  }

  if (getCurrentInstance()) {
    onBeforeUnmount(() => {
      if (typeof window !== "undefined") {
        window.removeEventListener("beforeunload", persistNow);
      }
      flush();
    });
  }

  return {
    sessions,
    activeSessionId,
    activeSession,
    create,
    rename,
    remove,
    switchTo,
    touch,
    flush,
  };
}

function resolveStorage(custom?: ChatSessionStorage): ChatSessionStorage {
  if (custom) return custom;
  if (typeof localStorage === "undefined") {
    return createMemoryStorage();
  }
  return {
    getItem(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch {
        // 静默降级
      }
    },
    removeItem(key) {
      try {
        localStorage.removeItem(key);
      } catch {
        // 静默降级
      }
    },
  };
}

function readPersisted(
  storage: ChatSessionStorage,
  key: string,
): PersistedSessions | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isPersistedSessions(parsed)) return null;
    const sessions = sortByUpdatedAt(parsed.sessions);
    const activeSessionId = sessions.some((item) => item.id === parsed.activeSessionId)
      ? parsed.activeSessionId
      : sessions[0].id;
    return { sessions, activeSessionId };
  } catch {
    return null;
  }
}

function isPersistedSessions(value: unknown): value is PersistedSessions {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<PersistedSessions>;
  if (!Array.isArray(record.sessions) || record.sessions.length === 0) return false;
  if (typeof record.activeSessionId !== "string") return false;
  return record.sessions.every(isChatSession);
}

function isChatSession(value: unknown): value is ChatSession {
  if (!value || typeof value !== "object") return false;
  const session = value as Partial<ChatSession>;
  return (
    typeof session.id === "string" &&
    session.id.length > 0 &&
    typeof session.title === "string" &&
    typeof session.createdAt === "string" &&
    typeof session.updatedAt === "string"
  );
}

function createFreshState(
  createId: () => string,
  now: () => Date,
): PersistedSessions {
  const timestamp = now().toISOString();
  const session: ChatSession = {
    id: createId(),
    title: DEFAULT_SESSION_TITLE,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  return { sessions: [session], activeSessionId: session.id };
}

function sortByUpdatedAt(sessions: ChatSession[]): ChatSession[] {
  return [...sessions].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

function genId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
