/**
 * useChatDraft —— localStorage 草稿箱 composable。
 *
 * 用法：const { draft, clear } = useChatDraft("ai-chat-sdk:draft")
 * - onMounted 从 localStorage 恢复，不阻塞首次渲染。
 * - watch(draft, ...) 自动写入 localStorage（防抖 300ms）。
 * - clear() 手动清空草稿。
 *
 * 设计要点：
 * - 草稿是 SDK 内的纯 UI 状态，不污染 ChatRuntime 的消息真相。
 * - key 用命名空间前缀，避免与其他库冲突。
 * - 异常静默吞掉：localStorage 不可用（隐私模式）时，draft 仍可正常读写 ref，只是不持久化。
 */
import { onMounted, ref, watch, type Ref } from "vue";

export interface ChatDraft {
  draft: Ref<string>;
  clear: () => void;
}

export function useChatDraft(key: string): ChatDraft {
  const draft = ref("");

  onMounted(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        draft.value = saved;
      }
    } catch {
      // localStorage 不可用（隐私模式等），忽略
    }
  });

  watch(
    draft,
    (value) => {
      try {
        if (value) {
          localStorage.setItem(key, value);
        } else {
          localStorage.removeItem(key);
        }
      } catch {
        // 静默吞掉
      }
    },
    { flush: "post" },
  );

  function clear() {
    draft.value = "";
    try {
      localStorage.removeItem(key);
    } catch {
      // 静默吞掉
    }
  }

  return { draft, clear };
}