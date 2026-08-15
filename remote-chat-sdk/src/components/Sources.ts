import { defineComponent, h, type PropType } from "vue";
import type { SourceUrlUIPart, SourceDocumentUIPart } from "../types";

/**
 * Sources —— 引用来源行。
 * 把一条助手消息内所有 source-url / source-document part 聚合成一排圆形标签，
 * 点击可打开外部链接。
 */
export const Sources = defineComponent({
  name: "Sources",
  props: {
    parts: {
      type: Array as PropType<Array<SourceUrlUIPart | SourceDocumentUIPart>>,
      required: true,
    },
  },
  setup(props) {
    if (props.parts.length === 0) return () => null;

    return () =>
      h(
        "div",
        { class: "flex flex-wrap gap-1.5 mt-1" },
        props.parts.map((source, index) => {
          const label =
            source.type === "source-url"
              ? source.title || source.url
              : source.title || source.filename || `来源 ${index + 1}`;
          const href =
            source.type === "source-url" ? source.url : undefined;

          return h(
            href ? "a" : "span",
            {
              key: source.sourceId || index,
              ...(href
                ? {
                    href,
                    target: "_blank",
                    rel: "noopener noreferrer",
                  }
                : {}),
              class:
                "inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs text-blue-700 hover:bg-blue-100 transition-colors no-underline",
            },
            `📎 ${label}`,
          );
        }),
      );
  },
});
