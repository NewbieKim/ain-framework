import { computed, defineComponent, h, onMounted, ref, watch, type PropType } from "vue";
import { useRemoteChat } from "../composables/useRemoteChat"; // 使用 Remote Chat 功能
import { useRemoteSession } from "../composables/useRemoteSession"; // 使用 Remote Session 功能
import { RemoteApiClient } from "../services/remoteApi"; // 使用 Remote API 客户端
import type { RemoteConfirmationState, RemoteProviderProps } from "../types";
import { RemoteLauncher } from "./RemoteLauncher"; // 悬浮入口
import { RemotePanel } from "./RemotePanel"; // 对话容器

export const RemoteProvider = defineComponent({
  name: "RemoteProvider",
  emits: {
    confirmation: (_payload: RemoteConfirmationState | undefined) => true,
    stop: () => true,
    confirmTool: () => true,
    cancelTool: () => true,
  },
  props: {
    apiBaseUrl: {
      type: String,
      required: true,
    },
    clientId: {
      type: String,
      default: undefined,
    },
    pageContextProvider: {
      type: Function as PropType<RemoteProviderProps["pageContextProvider"]>,
      required: true,
    },
    toolClient: {
      type: Object as PropType<RemoteProviderProps["toolClient"]>,
      required: true,
    },
  },
  setup(props, { slots, emit }) {
    const panelOpen = ref(false);
    const apiClient = new RemoteApiClient(props.apiBaseUrl); // 创建RemoteApiClient实例，对接后端 API
    const providerProps = props as RemoteProviderProps;
    const remoteSession = useRemoteSession(apiClient, providerProps);
    const remoteChat = useRemoteChat(apiClient, providerProps, () => remoteSession.session.value);
    const combinedError = computed(() => remoteChat.errorMessage.value || remoteSession.errorMessage.value);

    onMounted(() => {
      void remoteSession.createSession();
    });
    watch(
      () => remoteChat.confirmation.value,
      (value) => {
        emit("confirmation", value);
      },
      { immediate: true },
    );

    function openPanel() {
      panelOpen.value = true;
      if (!remoteSession.session.value) {
        void remoteSession.createSession();
      }
    }

    return () =>
      h("div", { class: "remoteProvider" }, [
        slots.default?.(),
        h(RemoteLauncher, {
          status: remoteSession.status.value,
          open: panelOpen.value,
          onToggle: () => {
            panelOpen.value = !panelOpen.value;
          },
          onReconnect: () => {
            panelOpen.value = true;
            void remoteSession.createSession();
          },
          onClick: openPanel,
        }),
        panelOpen.value
          ? h(RemotePanel, {
              status: remoteSession.status.value,
              messages: remoteChat.messages.value,
              sending: remoteChat.sending.value,
              streaming: remoteChat.streaming.value,
              lifecycleStatus: remoteChat.lifecycleStatus.value,
              errorMessage: combinedError.value,
              confirmation: remoteChat.confirmation.value,
              onSend: (message: string) => {
                void remoteChat.sendMessage(message);
              },
              onStop: () => {
                remoteChat.stop();
                emit("stop");
              },
              onConfirmTool: () => {
                remoteChat.confirmTool();
                emit("confirmTool");
              },
              onCancelTool: () => {
                remoteChat.cancelTool();
                emit("cancelTool");
              },
              onClose: () => {
                panelOpen.value = false;
              },
              onReconnect: () => {
                void remoteSession.createSession();
              },
              onRegenerate: (content: string) => {
                void remoteChat.sendMessage(content);
              },
            })
          : null,
      ]);
  },
});