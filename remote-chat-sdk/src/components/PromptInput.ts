/**
 * PromptInput —— 正式输入区组件。
 *
 * 功能：
 *   - IME 输入法兼容：compositionstart/end，拼音候选期 Enter 不提交。
 *   - Enter 提交 / Shift+Enter 换行。
 *   - textarea 自动撑高（最大高度限制，超出滚动）。
 *   - 状态切换：流式中显示「停止」按钮(调 runtime.stop)，否则「发送」(调 runtime.send)。
 *   - Day8：附件选择 / 拖拽 / 待发送列表，发送时把 FileUIPart 交给 runtime。
 *
 * 不持真相：输入文本和待发送附件都是本地 UI 态，发送时调 runtime.send(text, files)。
 */
import { computed, defineComponent, h, nextTick, ref } from "vue";
import { useAttachment } from "../composables/useAttachment";
import { useChatDraft } from "../composables/useChatDraft";
import { useChatRuntime } from "../composables/useChatRuntime";
import { AttachmentPicker } from "./AttachmentPicker";

export const PromptInput = defineComponent({
  name: "PromptInput",
  props: {
    /** 草稿 localStorage key。按会话隔离时由业务系统传入，例如 `ai-chat-sdk:draft:${sessionId}` */
    draftKey: {
      type: String,
      default: "ai-chat-sdk:draft",
    },
  },
  setup(props) {
    const runtime = useChatRuntime();
    const { draft: input, clear: clearDraft } = useChatDraft(props.draftKey);
    const attachment = useAttachment();
    const composing = ref(false);
    const textareaRef = ref<HTMLTextAreaElement | null>(null);

    const isStreaming = computed(() => runtime.status.value === "streaming");
    const hasError = computed(() =>
      attachment.items.value.some((item) => item.status === "error"),
    );
    const canSend = computed(
      () =>
        (input.value.trim().length > 0 || attachment.readyParts.value.length > 0) &&
        !isStreaming.value &&
        !attachment.isBusy.value &&
        !hasError.value,
    );

    function autoResize() {
      const el = textareaRef.value;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    }

    function submit() {
      const text = input.value.trim();
      const files = attachment.readyParts.value;
      if (isStreaming.value || attachment.isBusy.value || hasError.value) return;
      if (!text && files.length === 0) return;
      runtime.send(text, files);
      clearDraft();
      attachment.clear();
      nextTick(() => autoResize());
    }

    function onKeydown(event: KeyboardEvent) {
      if (composing.value || event.isComposing) return;
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        submit();
      }
    }

    return () =>
      h(
        AttachmentPicker,
        {
          items: attachment.items.value,
          disabled: isStreaming.value,
          onPick: (files: File[]) => {
            void attachment.addFiles(files);
          },
          onRemove: (id: string) => attachment.remove(id),
          onRetry: (id: string) => {
            void attachment.retry(id);
          },
          onCancel: (id: string) => attachment.cancel(id),
        },
        {
          default: () => [
            h("textarea", {
              ref: textareaRef,
              value: input.value,
              class: [
                "flex-1 resize-none rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-chat-text",
                "shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]",
                "focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-200/70",
                "placeholder:text-chat-muted",
                "max-h-[200px] min-h-[44px]",
              ],
              rows: 1,
              placeholder: "输入消息，点击附件图标选择文件，点击发送按钮",
              disabled: isStreaming.value,
              onInput: (event: Event) => {
                input.value = (event.target as HTMLTextAreaElement).value;
                autoResize();
              },
              onCompositionstart: () => {
                composing.value = true;
              },
              onCompositionend: () => {
                composing.value = false;
              },
              onKeydown,
            }),
            isStreaming.value
              ? h(
                  "button",
                  {
                    type: "button",
                    class:
                      "flex-shrink-0 rounded-2xl border-0 bg-red-500 px-4 py-2.5 text-sm font-medium text-white shadow-[0_8px_20px_-10px_rgba(239,68,68,0.8)] hover:bg-red-600 transition-colors",
                    onClick: () => runtime.stop(),
                  },
                  "停止",
                )
              : h(
                  "button",
                  {
                    type: "button",
                    class:
                      "flex-shrink-0 rounded-2xl border-0 bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white shadow-[0_8px_20px_-10px_rgba(79,70,229,0.85)] hover:bg-indigo-400 transition-colors disabled:opacity-40 disabled:shadow-none",
                    disabled: !canSend.value,
                    onClick: submit,
                  },
                  "发送",
                ),
          ],
        },
      );
  },
});