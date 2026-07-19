import { defineComponent, h, type PropType } from "vue";
import type { RemoteConnectionStatus } from "../types";

export const RemoteLauncher = defineComponent({
  name: "RemoteLauncher",
  props: {
    status: {
      type: String as PropType<RemoteConnectionStatus>,
      required: true,
    },
    open: {
      type: Boolean,
      required: true,
    },
  },
  emits: ["toggle", "reconnect"],
  setup(props, { emit }) {
    return () =>
      h(
        "button",
        {
          class: ["remoteLauncher", `remoteLauncher--${props.status}`, props.open ? "is-open" : ""],
          type: "button",
          onClick: () => emit(props.status === "error" || props.status === "offline" ? "reconnect" : "toggle"),
          title: getStatusText(props.status),
        },
        `Remote · ${getStatusText(props.status)}`,
      );
  },
});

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
