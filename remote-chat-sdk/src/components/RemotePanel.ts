import {
  computed,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type PropType,
} from "vue";
import { RemoteMessageList } from "./RemoteMessageList";
import { RemoteToolConfirmation } from "./RemoteToolConfirmation";
import type {
  RemoteChatLifecycleStatus,
  RemoteConfirmationState,
  RemoteConnectionStatus,
  RemoteMessageViewModel,
} from "../types";

export const RemotePanel = defineComponent({
  name: "RemotePanel",
  props: {
    status: {
      type: String as PropType<RemoteConnectionStatus>,
      required: true,
    },
    messages: {
      type: Array as PropType<RemoteMessageViewModel[]>,
      required: true,
    },
    sending: {
      type: Boolean,
      required: true,
    },
    streaming: {
      type: Boolean,
      required: true,
    },
    lifecycleStatus: {
      type: String as PropType<RemoteChatLifecycleStatus>,
      required: true,
    },
    errorMessage: {
      type: String,
      default: "",
    },
    confirmation: {
      type: Object as PropType<RemoteConfirmationState | undefined>,
      default: undefined,
    },
  },
  emits: ["send", "stop", "close", "reconnect", "confirmTool", "cancelTool", "regenerate"],
  setup(props, { emit }) {
    const quickPrompts = [
      "写一篇关于人工智能的文章",
      "帮我分析一下近期股市走势",
      "解释量子计算的原理",
      "推荐一些学习编程的资源",
    ];
    const isEmptyConversation = computed(() => props.messages.length === 0);
    const sendDisabled = computed(() => props.sending || props.status !== "connected");
    const inputValue = ref("");
    const sendBtnDisabled = computed(() => sendDisabled.value || !inputValue.value.trim());

    const panelRef = ref<HTMLElement | null>(null);
    const panelPosition = ref({ x: 24, y: 84 });
    const positionReady = ref(false);
    const dragging = ref(false);
    const dragOffset = ref({ x: 0, y: 0 });

    function handleSend(payload: unknown) {
      const message = normalizeInputPayload(payload).trim();
      if (!message || sendDisabled.value) {
        return;
      }
      emit("send", message);
      inputValue.value = "";
    }

    function sendQuickPrompt(prompt: string) {
      if (sendDisabled.value) {
        return;
      }
      emit("send", prompt);
      inputValue.value = "";
    }

    function submitInput() {
      handleSend(inputValue.value);
    }

    function clampPosition(x: number, y: number) {
      const panel = panelRef.value;
      const width = panel?.offsetWidth ?? 0;
      const height = panel?.offsetHeight ?? 0;
      const maxX = Math.max(16, window.innerWidth - width - 16);
      const maxY = Math.max(16, window.innerHeight - height - 16);
      return {
        x: Math.min(Math.max(16, x), maxX),
        y: Math.min(Math.max(16, y), maxY),
      };
    }

    function getDefaultPosition() {
      const panel = panelRef.value;
      const width = panel?.offsetWidth ?? 0;
      const height = panel?.offsetHeight ?? 0;
      return clampPosition(window.innerWidth - width - 24, window.innerHeight - height - 84);
    }

    function handlePointerDown(event: PointerEvent) {
      if (!panelRef.value) {
        return;
      }
      if ((event.target as HTMLElement).closest("button")) {
        return;
      }
      dragging.value = true;
      const rect = panelRef.value.getBoundingClientRect();
      dragOffset.value = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    }

    function handlePointerMove(event: PointerEvent) {
      if (!dragging.value) {
        return;
      }
      const nextX = event.clientX - dragOffset.value.x;
      const nextY = event.clientY - dragOffset.value.y;
      panelPosition.value = clampPosition(nextX, nextY);
    }

    function handlePointerUp(event: PointerEvent) {
      if (!dragging.value) {
        return;
      }
      dragging.value = false;
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    }

    function syncPositionToViewport(force = false) {
      if (!panelRef.value) {
        return;
      }

      if (!positionReady.value || force) {
        panelPosition.value = getDefaultPosition();
        positionReady.value = true;
        return;
      }

      panelPosition.value = clampPosition(panelPosition.value.x, panelPosition.value.y);
    }

    const handleViewportResize = () => syncPositionToViewport();

    watch(
      () => props.status,
      (status) => {
        if (status !== "connected") {
          inputValue.value = "";
        }
      },
    );

    onMounted(() => {
      void nextTick().then(() => syncPositionToViewport(true));
      window.addEventListener("resize", handleViewportResize);
    });

    onBeforeUnmount(() => {
      window.removeEventListener("resize", handleViewportResize);
    });

    function handleRegenerate(userContent: string) {
      if (sendDisabled.value) return;
      emit("regenerate", userContent);
    }

    return () => {
      const panelStyle = positionReady.value
        ? {
            left: `${panelPosition.value.x}px`,
            top: `${panelPosition.value.y}px`,
            right: "auto",
            bottom: "auto",
          }
        : {
            right: "24px",
            bottom: "84px",
          };

      return h(
        "aside",
        {
          class: ["remotePanel", dragging.value ? "remotePanel--dragging" : ""],
          ref: panelRef,
          style: panelStyle,
        },
        [
          h(
            "header",
            {
              class: "remotePanel__header",
              onPointerdown: handlePointerDown,
              onPointermove: handlePointerMove,
              onPointerup: handlePointerUp,
              onPointercancel: handlePointerUp,
            },
            [
              h("div", null, [
                h("strong", null, "LTBOT"),
                h("span", { class: "remotePanel__status" }, `状态：${getStatusText(props.status)}`),
              ]),
              h("button", { type: "button", onClick: () => emit("close") }, "关闭"),
            ],
          ),
          props.errorMessage
            ? h("div", { class: "remotePanel__error" }, [
                h("span", null, props.errorMessage),
                h("button", { type: "button", onClick: () => emit("reconnect") }, "重试连接"),
              ])
            : null,
          h("div", { class: "remotePanel__body" }, [
            isEmptyConversation.value
              ? h("section", { class: "remotePanel__welcome" }, [
                  h("div", { class: "remotePanel__logoWrap" }, [
                    h("span", { class: "remotePanel__logo" }, "\uD83E\uDD16"),
                  ]),
                  h("h3", { class: "remotePanel__title" }, "今天有什么可以帮到你？"),
                  h(
                    "div",
                    { class: "remotePanel__suggestions" },
                    quickPrompts.map((prompt) =>
                      h(
                        "button",
                        {
                          key: prompt,
                          type: "button",
                          class: "remotePanel__suggestionBtn",
                          disabled: sendDisabled.value,
                          onClick: () => sendQuickPrompt(prompt),
                        },
                        prompt,
                      ),
                    ),
                  ),
                ])
              : null,
            h("section", { class: "remotePanel__chatListWrap" }, [
              isEmptyConversation.value
                ? null
                : h(RemoteMessageList, {
                    messages: props.messages,
                    onRegenerate: (content: string) => handleRegenerate(content),
                  }),
              props.sending ? h("div", { class: "remotePanel__streamHint" }, "思考中...") : null,
            ]),
            h("div", { class: "remotePanel__footer" }, [
              h(RemoteToolConfirmation, {
                confirmation: props.confirmation,
                onConfirm: () => emit("confirmTool"),
                onCancel: () => emit("cancelTool"),
              }),
              h("div", { class: "remotePanel__inputBar" }, [
                h("textarea", {
                  class: "remotePanel__textarea",
                  value: inputValue.value,
                  disabled: props.status !== "connected" || props.sending,
                  placeholder:
                    props.status === "connected" ? "给 LTBOT 发送消息" : "请先连接 Remote session",
                  rows: 1,
                  onInput: (event: Event) => {
                    inputValue.value = normalizeInputPayload((event.target as HTMLTextAreaElement).value);
                  },
                  onKeydown: (event: KeyboardEvent) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      if (!props.sending) {
                        submitInput();
                      }
                    }
                  },
                }),
                props.sending
                  ? h(
                      "button",
                      {
                        type: "button",
                        class: "remotePanel__actionBtn remotePanel__actionBtn--stop",
                        onClick: () => emit("stop"),
                      },
                      "终止",
                    )
                  : h(
                      "button",
                      {
                        type: "button",
                        class: "remotePanel__actionBtn remotePanel__actionBtn--send",
                        disabled: sendBtnDisabled.value,
                        onClick: submitInput,
                      },
                      "发送",
                    ),
              ]),
              h("div", { class: "remotePanel__tips" }, getLifecycleTip(props.lifecycleStatus, props.status)),
            ]),
          ]),
        ],
      );
    };
  },
});

function normalizeInputPayload(payload: unknown) {
  if (typeof payload === "string") {
    return payload;
  }

  if (typeof payload === "object" && payload) {
    const maybeContent = (payload as { content?: unknown; value?: unknown }).content;
    if (typeof maybeContent === "string") {
      return maybeContent;
    }

    const maybeValue = (payload as { content?: unknown; value?: unknown }).value;
    if (typeof maybeValue === "string") {
      return maybeValue;
    }
  }

  return "";
}

function getLifecycleTip(status: RemoteChatLifecycleStatus, connectionStatus: RemoteConnectionStatus) {
  if (connectionStatus !== "connected") {
    return `当前状态：${getStatusText(connectionStatus)}。`;
  }

  const tips: Record<RemoteChatLifecycleStatus, string> = {
    idle: "已连接，可以开始提问。",
    streaming: "正在生成中，可点击停止。",
    done: "回复完成，可继续追问。",
    error: "回复出现异常，可重试。",
    stopped: "已停止当前生成。",
  };

  return tips[status];
}

function getStatusText(status: RemoteConnectionStatus) {
  const textMap: Record<RemoteConnectionStatus, string> = {
    idle: "未连接",
    creatingSession: "连接中",
    connected: "已连接",
    reconnecting: "重连中",
    expired: "已过期",
    offline: "页面离线",
    unauthorized: "未授权",
    error: "异常",
  };

  return textMap[status];
}
