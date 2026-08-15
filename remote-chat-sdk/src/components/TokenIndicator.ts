/**
 * TokenIndicator —— 上下文窗口消耗指示器。
 *
 * 从 runtime 读取可选的 usedTokens / maxTokens，渲染彩色进度条 + 文字。
 * - usedTokens 缺失时整个组件不渲染（不占布局）。
 * - 绿色 <50%，黄色 50-80%，红色 >80%。
 *
 * 设计要点：零 props，全靠 useChatRuntime() 拿数据。
 * 业务系统不提供 token 数据时，组件静默消失，不产生空白区域。
 */
import { computed, defineComponent, h } from "vue";
import { useChatRuntime } from "../composables/useChatRuntime";

export const TokenIndicator = defineComponent({
  name: "TokenIndicator",
  setup() {
    const runtime = useChatRuntime();
    const used = computed(() => runtime.usedTokens?.value);
    const max = computed(() => runtime.maxTokens?.value);
    const ratio = computed(() =>
      max.value && max.value > 0 ? used.value! / max.value : 0,
    );
    const pct = computed(() => Math.min(Math.round(ratio.value * 100), 100));
    const colorClass = computed(() => {
      if (ratio.value > 0.8) return "bg-red-500";
      if (ratio.value > 0.5) return "bg-yellow-500";
      return "bg-green-500";
    });

    const formatTokens = (n: number): string => {
      if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
      return String(n);
    };

    return () => {
      if (used.value == null || max.value == null) return null;
      return h("div", { class: "flex items-center gap-2 text-xs text-chat-muted" }, [
        h("span", null, `${formatTokens(used.value!)} / ${formatTokens(max.value!)} tokens`),
        h(
          "div",
          { class: "h-1.5 w-24 rounded-full bg-chat-border overflow-hidden" },
          h("div", {
            class: `h-full rounded-full transition-all duration-300 ${colorClass.value}`,
            style: { width: `${pct.value}%` },
          }),
        ),
      ]);
    };
  },
});