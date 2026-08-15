/**
 * useStickToBottom —— 智能滚动。
 *
 * 规则：
 *   - 用户在底部时，新内容自动跟随滚动到底。
 *   - 用户上滑了，暂停自动滚动（保留 ta 看历史的位置）。
 *   - 用户滚回底部（或调 scrollToBottom），恢复跟随。
 *
 * 用法：
 *   const { scrollRef, isStuck, scrollToBottom } = useStickToBottom({ contentKey });
 *   <div ref="scrollRef">...</div>
 *
 * contentKey: 一个 Ref<number>，只要**任意消息内容变化**它的值就变。
 *   流式时同一条消息的文字增长会使 contentKey 变化 -> 触发自动滚动。
 */
import { onMounted, onBeforeUnmount, ref, watch, type Ref } from "vue";

export interface StickToBottom {
  scrollRef: Ref<HTMLElement | null>;
  isStuck: Ref<boolean>;
  scrollToBottom: () => void;
}

const THRESHOLD = 50; // 离底部 ≤50px 就算 “在底部”

export function useStickToBottom(deps?: { contentKey?: Ref<number> }): StickToBottom {
  const scrollRef = ref<HTMLElement | null>(null);
  const isStuck = ref(true);

  function computeStuck() {
    const el = scrollRef.value;
    if (!el) return;
    // const distanceToBottom = 滚动总高度 - 当前滚动位置 - 可视高度,isStuck = 距离 ≤50
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isStuck.value = distanceToBottom <= THRESHOLD;
  }

  function scrollToBottom() { // 手动调用时强制到底，并恢复自动跟随。
    const el = scrollRef.value;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    isStuck.value = true;
  }

  // 内容变化时自动滚动到底部
  function smoothScrollToBottom() {
    if (!isStuck.value) return;
    const el = scrollRef.value;
    if (!el) return;
    // 用 requestAnimationFrame 保证 DOM 渲染完再滚动
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }

  function onScroll() {
    computeStuck();
  }

  onMounted(() => {
    const el = scrollRef.value;
    if (el) el.addEventListener("scroll", onScroll, { passive: true });
    requestAnimationFrame(scrollToBottom);
  });

  onBeforeUnmount(() => {
    const el = scrollRef.value;
    if (el) el.removeEventListener("scroll", onScroll);
  });

  // 只要内容变化（消息新增 / 文字流式增长），就触发一次自动滚底，但只有用户在底部时才滚，用户上滑就不滚
  if (deps?.contentKey) {
    watch(deps.contentKey, (_, old) => {
      if (old !== undefined) {
        smoothScrollToBottom();
      }
    });
  }

  return { scrollRef, isStuck, scrollToBottom };
}