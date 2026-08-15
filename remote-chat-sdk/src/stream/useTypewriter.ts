/**
 * useTypewriter —— 打字机节流：让高频 text-delta 平滑渲染。
 *
 * 为什么需要：
 * - 真实后端可能一次吐一大段 delta，直接赋值会闪屏
 * - 打字机把「真相」和「展示」分离：messages 始终持有完整文本，
 *   这里只控制 displayed 每次展示多少字符，数据永远不丢
 *
 * 行为：
 * - source 变长时按 charsPerTick/intervalMs 匀速追加
 * - done 为 true 时立即 flush 剩余文本（text-end / 停止）
 * - autoFlushDelayMs 内没有新内容也 flush，防止流卡死时一直闪烁
 */
import { onBeforeUnmount, ref, watch, watchEffect, type Ref } from "vue";

export interface TypewriterOptions {
  /** 总开关；false 时直接显示全文（例如历史消息不做打字效果） */
  enabled?: boolean | Readonly<Ref<boolean>>;
  /** 每帧间隔，默认 16ms（一帧） */
  intervalMs?: number;
  /** 每帧追加字符数，默认 2 */
  charsPerTick?: number;
  /** 完成信号：变 true 立即 flush */
  done?: Readonly<Ref<boolean>>;
  /** 没有新内容超过该毫秒数就 flush 剩余，默认 400 */
  autoFlushDelayMs?: number;
}

export interface Typewriter {
  displayed: Readonly<Ref<string>>;
  isTyping: Readonly<Ref<boolean>>;
  flush: () => void;
}

export function useTypewriter(
  source: Readonly<Ref<string>>,
  options: TypewriterOptions = {},
): Typewriter {
  const intervalMs = options.intervalMs ?? 16;
  const charsPerTick = options.charsPerTick ?? 2;
  const autoFlushDelayMs = options.autoFlushDelayMs ?? 400;
  const enabledRef = resolveEnabled(options.enabled);
  const doneRef = options.done;

  const displayed = ref("");
  const isTyping = ref(false);
  let tickTimer: ReturnType<typeof setInterval> | undefined;
  let autoFlushTimer: ReturnType<typeof setTimeout> | undefined;

  function clearTimers() {
    if (tickTimer !== undefined) {
      clearInterval(tickTimer);
      tickTimer = undefined;
    }
    if (autoFlushTimer !== undefined) {
      clearTimeout(autoFlushTimer);
      autoFlushTimer = undefined;
    }
  }

  function flush() {
    clearTimers();
    displayed.value = source.value;
    isTyping.value = false;
  }

  function scheduleAutoFlush() {
    if (autoFlushDelayMs <= 0) return;
    if (autoFlushTimer !== undefined) {
      clearTimeout(autoFlushTimer);
    }
    autoFlushTimer = setTimeout(() => {
      if (displayed.value.length < source.value.length) {
        flush();
      }
    }, autoFlushDelayMs);
  }

  function tick() {
    const next = source.value;
    const shown = displayed.value.length;
    if (shown >= next.length) {
      stopTicking();
      return;
    }
    displayed.value = next.slice(0, Math.min(next.length, shown + charsPerTick));
    isTyping.value = true;
    scheduleAutoFlush();
    if (displayed.value.length >= next.length) {
      stopTicking();
    }
  }

  function stopTicking() {
    if (tickTimer !== undefined) {
      clearInterval(tickTimer);
      tickTimer = undefined;
    }
    isTyping.value = false;
  }

  function startTicking() {
    if (tickTimer !== undefined) return;
    tickTimer = setInterval(tick, intervalMs);
  }

  // 来源变化：增长就启动打字机，缩短（重新生成）就回退
  watchEffect(() => {
    const next = source.value;
    if (!enabledRef.value) {
      if (displayed.value !== next) {
        displayed.value = next;
        isTyping.value = false;
      }
      return;
    }
    if (next.length < displayed.value.length) {
      displayed.value = next;
    }
    if (next.length > displayed.value.length) {
      startTicking();
      scheduleAutoFlush();
    }
  });

  // done 信号到达时立即补齐剩余文本
  if (doneRef) {
    watch(doneRef, (done) => {
      if (done) flush();
    });
  }

  onBeforeUnmount(clearTimers);

  return { displayed, isTyping, flush };
}

function resolveEnabled(enabled: TypewriterOptions["enabled"]): Readonly<Ref<boolean>> {
  if (enabled === undefined) {
    return ref(true);
  }
  return typeof enabled === "boolean" ? ref(enabled) : enabled;
}
