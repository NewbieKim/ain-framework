/**
 * ChatProvider —— SDK 的根容器。
 *
 * 职责只有一个：把业务系统传进来的 runtime 通过 provide 分发给子组件。
 * 它不创建消息、不连后端、不做流式——真相全在业务系统侧的 runtime 里。
 *
 * 用法：
 *   <ChatProvider :runtime="runtime">
 *     <MessageList />
 *     <PromptInput />
 *   </ChatProvider>
 *
 * 设计要点，这里用 Vue 的 provide。
 * Provider 本身不渲染额外 DOM 节点（只透传默认插槽），让布局完全由业务系统控制。
 */
import { computed, defineComponent, provide, type PropType } from "vue";
import { ChatRuntimeKey } from "../composables/useChatRuntime";
import type { ChatProviderProps, ChatRuntime } from "../types";

export const ChatProvider = defineComponent({
  name: "ChatProvider",
  props: {
    runtime: {
      type: Object as PropType<ChatRuntime>,
      required: true,
    },
  },
  setup(props: ChatProviderProps) {
    // 注入 computed ref：业务系统切换 runtime 对象时，
    // 子组件通过 useChatRuntime() 拿到的消息/状态会自动跟随，无需重新挂载。
    const runtimeRef = computed(() => props.runtime);
    provide(ChatRuntimeKey, runtimeRef);
    // setup 不返回渲染函数，渲染交给下面的 render 选项。
  },
  // 只透传默认插槽，不产生包裹节点（fragment 式渲染）。
  render() {
    return this.$slots.default?.();
  },
});
