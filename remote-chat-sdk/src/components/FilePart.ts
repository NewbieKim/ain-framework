/**
 * FilePart —— 消息内的附件渲染（txt / 图片 / PDF）。
 *
 * 对齐 AI SDK FileUIPart：type + mediaType + filename + url。
 * url 可以是 data URL（demo 持久化用）或远程/blob URL。
 * 组件不创建 object URL，因此也不 revoke——谁创建谁释放。
 */
import { computed, defineComponent, h, onMounted, ref, Teleport, type PropType, type VNode } from "vue";
import type { FileUIPart } from "../types";
import { classifyFile, decodeFilePartText } from "../utils/file";

export const FilePart = defineComponent({
  name: "FilePart",
  props: {
    part: {
      type: Object as PropType<FileUIPart>,
      required: true,
    },
  },
  setup(props) {
    const kind = computed(() => classifyFile(props.part.mediaType, props.part.filename));
    const open = ref(false);
    const textContent = ref<string | null>(null);
    const textError = ref("");

    onMounted(() => {
      if (kind.value !== "txt") return;
      void decodeFilePartText(props.part.url)
        .then((text) => {
          textContent.value = text;
        })
        .catch((error) => {
          textError.value = error instanceof Error ? error.message : "无法读取文本";
        });
    });

    function close() {
      open.value = false;
    }

    return () => {
      const filename = props.part.filename || "未命名文件";
      const preview =
        kind.value === "image"
          ? imageCard(filename, props.part.url, () => {
              open.value = true;
            })
          : kind.value === "pdf"
            ? fileCard("PDF", filename, () => {
                open.value = true;
              })
            : kind.value === "txt"
              ? textCard(filename, textContent.value, textError.value)
              : fileCard("FILE", filename);

      return [
        preview,
        open.value
          ? h(Teleport, { to: "body" }, [
              lightbox(
                filename,
                kind.value === "pdf"
                  ? h("iframe", {
                      src: props.part.url,
                      title: filename,
                      class: "h-[min(70vh,32rem)] w-[min(90vw,48rem)] rounded-lg bg-white",
                    })
                  : h("img", {
                      src: props.part.url,
                      alt: filename,
                      class: "max-h-[80vh] max-w-[90vw] rounded-lg object-contain",
                    }),
                close,
              ),
            ])
          : null,
      ];
    };
  },
});

function imageCard(filename: string, url: string, onClick: () => void) {
  return h(
    "button",
    {
      type: "button",
      class: "block overflow-hidden rounded-xl border border-white/30 bg-white text-left shadow-sm",
      onClick,
    },
    [
      h("img", {
        src: url,
        alt: filename,
        class: "max-h-48 max-w-full object-contain",
      }),
      h("div", { class: "truncate px-2 py-1 text-[11px] text-slate-500" }, filename),
    ],
  );
}

function textCard(filename: string, text: string | null, error: string) {
  const preview = error ? error : text == null ? "读取中…" : text.slice(0, 280) || "（空文件）";
  return h(
    "div",
    {
      class:
        "w-full max-w-sm overflow-hidden rounded-xl border border-white/30 bg-white text-slate-800 shadow-sm",
    },
    [
      h("div", { class: "flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-xs font-medium" }, [
        h("span", { class: "rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500" }, "TXT"),
        h("span", { class: "truncate" }, filename),
      ]),
      h(
        "pre",
        { class: "max-h-32 overflow-auto whitespace-pre-wrap px-3 py-2 text-xs text-slate-600" },
        preview,
      ),
    ],
  );
}

function fileCard(badge: string, filename: string, onClick?: () => void) {
  return h(
    onClick ? "button" : "div",
    {
      type: onClick ? "button" : undefined,
      class:
        "flex w-full max-w-xs items-center gap-2 rounded-xl border border-white/30 bg-white px-3 py-2 text-left text-slate-800 shadow-sm",
      onClick,
    },
    [
      h(
        "span",
        { class: "rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600" },
        badge,
      ),
      h("span", { class: "min-w-0 flex-1 truncate text-sm" }, filename),
      onClick ? h("span", { class: "text-[11px] text-slate-400" }, "预览") : null,
    ],
  );
}

function lightbox(title: string, content: VNode, onClose: () => void) {
  return h(
    "div",
    {
      class:
        "fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm",
      onClick: onClose,
    },
    [
      h(
        "div",
        {
          class: "flex max-h-full max-w-full flex-col items-center gap-2",
          onClick: (event: Event) => event.stopPropagation(),
        },
        [
          h("div", { class: "flex w-full items-center justify-between gap-3 text-sm text-white" }, [
            h("span", { class: "truncate" }, title),
            h(
              "button",
              {
                type: "button",
                class: "rounded-lg border-0 bg-white/10 px-2 py-1 text-xs hover:bg-white/20",
                onClick: onClose,
              },
              "关闭",
            ),
          ]),
          content,
        ],
      ),
    ],
  );
}
