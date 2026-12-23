/**
 * AttachmentPicker —— 输入区附件选择器（只渲染，不持真相）。
 *
 * 待发送列表 / 状态从 props 读；选择、移除、重试、取消全部 emit。
 * 支持点击选择 + 拖拽放入。
 */
import { defineComponent, h, ref, type PropType } from "vue";
import type { PendingAttachment } from "../composables/useAttachment";
import { classifyFile, formatFileSize, DEFAULT_ATTACHMENT_ACCEPT } from "../utils/file";

export const AttachmentPicker = defineComponent({
  name: "AttachmentPicker",
  props: {
    items: {
      type: Array as PropType<readonly PendingAttachment[]>,
      required: true,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
    accept: {
      type: String,
      default: DEFAULT_ATTACHMENT_ACCEPT,
    },
  },
  emits: {
    pick: (_files: File[]) => true,
    remove: (_id: string) => true,
    retry: (_id: string) => true,
    cancel: (_id: string) => true,
  },
  setup(props, { emit, slots }) {
    const inputRef = ref<HTMLInputElement | null>(null);
    const dragging = ref(false);

    function openPicker() {
      if (props.disabled) return;
      inputRef.value?.click();
    }

    function onInputChange(event: Event) {
      const input = event.target as HTMLInputElement;
      const files = input.files ? Array.from(input.files) : [];
      input.value = "";
      if (files.length) emit("pick", files);
    }

    function onDragOver(event: DragEvent) {
      if (props.disabled) return;
      event.preventDefault();
      dragging.value = true;
    }

    function onDragLeave() {
      dragging.value = false;
    }

    function onDrop(event: DragEvent) {
      event.preventDefault();
      dragging.value = false;
      if (props.disabled) return;
      const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
      if (files.length) emit("pick", files);
    }

    return () =>
      h(
        "div",
        {
          class: "relative flex min-w-0 flex-1 flex-col gap-2",
          onDragover: onDragOver,
          onDragleave: onDragLeave,
          onDrop,
        },
        [
          props.items.length > 0
            ? h(
                "div",
                { class: "flex flex-wrap gap-2" },
                props.items.map((item) => pendingChip(item, emit)),
              )
            : null,
          h("div", { class: "flex min-w-0 items-end gap-2" }, [
            h("input", {
              ref: inputRef,
              type: "file",
              class: "hidden",
              accept: props.accept,
              multiple: true,
              disabled: props.disabled,
              onChange: onInputChange,
            }),
            h(
              "button",
              {
                type: "button",
                class: [
                  "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white p-0 text-slate-500 transition-all",
                  "hover:border-indigo-300 hover:text-indigo-600 hover:shadow-[0_0_16px_rgba(99,102,241,0.2)]",
                  "disabled:cursor-not-allowed disabled:opacity-40",
                ],
                disabled: props.disabled,
                title: "添加附件",
                "aria-label": "添加附件",
                onClick: openPicker,
              },
              paperclipIcon(),
            ),
            slots.default?.(),
          ]),
          dragging.value
            ? h(
                "div",
                {
                  class:
                    "pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-indigo-400 bg-indigo-50/80 text-sm font-medium text-indigo-600",
                },
                "放开以上传 txt / 图片 / PDF",
              )
            : null,
        ],
      );
  },
});

function pendingChip(
  item: PendingAttachment,
  emit: {
    (event: "remove", id: string): void;
    (event: "retry", id: string): void;
    (event: "cancel", id: string): void;
  },
) {
  const kind = classifyFile(item.mediaType, item.filename);
  return h(
    "div",
    {
      class: [
        "flex max-w-[220px] items-center gap-2 rounded-xl border bg-white px-2 py-1.5 text-xs shadow-sm",
        item.status === "error" ? "border-red-200" : "border-slate-200",
      ],
    },
    [
      kind === "image" && item.previewUrl
        ? h("img", {
            src: item.previewUrl,
            alt: item.filename,
            class: "h-9 w-9 shrink-0 rounded-lg object-cover",
          })
        : h(
            "span",
            {
              class:
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-semibold text-slate-500",
            },
            kind === "pdf" ? "PDF" : kind === "txt" ? "TXT" : "FILE",
          ),
      h("div", { class: "min-w-0 flex-1" }, [
        h("div", { class: "truncate font-medium text-slate-700" }, item.filename),
        item.status === "uploading"
          ? h("div", { class: "mt-1 h-1 overflow-hidden rounded-full bg-slate-100" }, [
              h("div", {
                class: "h-full rounded-full bg-indigo-500 transition-all",
                style: { width: `${item.progress}%` },
              }),
            ])
          : h(
              "div",
              {
                class: item.status === "error" ? "truncate text-red-500" : "text-slate-400",
              },
              item.status === "error"
                ? item.errorText ?? "失败"
                : formatFileSize(item.size),
            ),
      ]),
      item.status === "error"
        ? h(
            "button",
            {
              type: "button",
              class: "shrink-0 p-0 border-0 bg-transparent text-[11px] text-indigo-600 hover:underline",
              onClick: () => emit("retry", item.id),
            },
            "重试",
          )
        : item.status === "uploading"
          ? h(
              "button",
              {
                type: "button",
                class: "shrink-0 p-0 border-0 bg-transparent text-[11px] text-slate-400 hover:text-slate-600",
                onClick: () => emit("cancel", item.id),
              },
              "取消",
            )
          : null,
      h(
        "button",
        {
          type: "button",
          class: "shrink-0 p-0 border-0 bg-transparent text-slate-400 hover:text-red-500",
          title: "移除",
          onClick: () => emit("remove", item.id),
        },
        "×",
      ),
    ],
  );
}

function paperclipIcon() {
  return h(
    "svg",
    {
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.8",
      class: "h-5 w-5",
      "aria-hidden": "true",
    },
    [
      h("path", {
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        d: "m21.44 11.05-8.49 8.49a5.25 5.25 0 0 1-7.42-7.42l8.48-8.49a3.5 3.5 0 0 1 4.95 4.95l-8.48 8.48a1.75 1.75 0 1 1-2.48-2.47l7.78-7.78",
      }),
    ],
  );
}
