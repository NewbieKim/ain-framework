import { defineComponent, h, type PropType } from "vue";
import type { RemoteConfirmationState } from "../types";

export const RemoteToolConfirmation = defineComponent({
  name: "RemoteToolConfirmation",
  props: {
    confirmation: {
      type: Object as PropType<RemoteConfirmationState | undefined>,
      default: undefined,
    },
  },
  emits: ["confirm", "cancel"],
  setup(props, { emit }) {
    return () => {
      if (!props.confirmation) {
        return null;
      }

      return h("section", { class: "remoteConfirmation" }, [
        h("strong", null, "需要确认工具调用"),
        h("p", null, props.confirmation.summary),
        h("div", { class: "remoteConfirmation__actions" }, [
          h(
            "button",
            { type: "button", onClick: () => emit("cancel") },
            "取消",
          ),
          h(
            "button",
            { type: "button", class: "remoteConfirmation__confirm", onClick: () => emit("confirm") },
            "确认执行",
          ),
        ]),
      ]);
    };
  },
});
