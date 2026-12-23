/**
 * SessionList —— 历史对话面板（只渲染，不持真相）。
 *
 * 会话数组 / 当前激活 id 从 props 读；切换、重命名、删除全部 emit 给业务系统。
 * 组件内部只保留编辑态、三点菜单、二次确认这类纯 UI 状态。
 *
 * 典型用法：作为对话区右上角的浮层，由业务系统控制显隐。
 */
import {
  Teleport,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  type PropType,
} from "vue";
import type { ChatSession } from "../types";

export const SessionList = defineComponent({
  name: "SessionList",
  props: {
    sessions: {
      type: Array as PropType<readonly ChatSession[]>,
      required: true,
    },
    activeSessionId: {
      type: String,
      required: true,
    },
  },
  emits: {
    select: (_id: string) => true,
    rename: (_id: string, _title: string) => true,
    delete: (_id: string) => true,
  },
  setup(props, { emit }) {
    const editingId = ref<string | null>(null);
    const editingTitle = ref("");
    const menuId = ref<string | null>(null);
    const menuPos = ref<{ top: number; left: number } | null>(null);
    const pendingDeleteId = ref<string | null>(null);
    const inputRef = ref<HTMLInputElement | null>(null);

    function closeMenu() {
      menuId.value = null;
      menuPos.value = null;
      pendingDeleteId.value = null;
    }

    function startRename(session: ChatSession, event?: Event) {
      event?.stopPropagation();
      closeMenu();
      editingId.value = session.id;
      editingTitle.value = session.title;
      void nextTick(() => {
        inputRef.value?.focus();
        inputRef.value?.select();
      });
    }

    function commitRename() {
      if (!editingId.value) return;
      emit("rename", editingId.value, editingTitle.value);
      editingId.value = null;
    }

    function cancelRename() {
      editingId.value = null;
    }

    function toggleMenu(id: string, event: Event) {
      event.stopPropagation();
      editingId.value = null;
      if (menuId.value === id) {
        closeMenu();
        return;
      }
      const button = event.currentTarget as HTMLElement;
      const rect = button.getBoundingClientRect();
      const menuWidth = 112;
      menuPos.value = {
        top: rect.bottom + 6,
        left: Math.max(8, rect.right - menuWidth),
      };
      menuId.value = id;
      pendingDeleteId.value = null;
    }

    function requestDelete(id: string, event: Event) {
      event.stopPropagation();
      pendingDeleteId.value = id;
    }

    function confirmDelete(id: string, event: Event) {
      event.stopPropagation();
      closeMenu();
      emit("delete", id);
    }

    function selectSession(id: string) {
      if (editingId.value === id) return;
      closeMenu();
      emit("select", id);
    }

    function onDocumentPointer(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-session-menu]")) return;
      closeMenu();
    }

    onMounted(() => {
      document.addEventListener("mousedown", onDocumentPointer);
      window.addEventListener("resize", closeMenu);
    });
    onBeforeUnmount(() => {
      document.removeEventListener("mousedown", onDocumentPointer);
      window.removeEventListener("resize", closeMenu);
    });

    return () =>
      h(
        "div",
        {
          class:
            "flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-indigo-100/80 bg-white/90 shadow-[0_18px_50px_-24px_rgba(49,46,129,0.55),0_0_0_1px_rgba(99,102,241,0.08)] backdrop-blur-xl",
        },
        [
          h(
            "div",
            {
              class:
                "flex items-center justify-between border-b border-slate-200/80 px-4 py-3",
            },
            [
              h("span", { class: "text-sm font-semibold tracking-wide text-slate-800" }, "全部对话"),
              h("span", { class: "text-[11px] text-slate-400" }, `${props.sessions.length}`),
            ],
          ),
          h(
            "div",
            {
              class: "min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5",
              onScroll: closeMenu,
            },
            props.sessions.length === 0
              ? h(
                  "div",
                  { class: "px-3 py-10 text-center text-xs text-slate-400" },
                  "还没有历史对话",
                )
              : props.sessions.map((session) => {
                  const isActive = session.id === props.activeSessionId;
                  const isEditing = editingId.value === session.id;
                  const menuOpen = menuId.value === session.id;

                  return h(
                    "div",
                    {
                      key: session.id,
                      class: [
                        "relative mb-0.5 flex items-center gap-2 rounded-xl px-2.5 py-2 text-sm transition-colors",
                        isActive
                          ? "bg-indigo-50/90 text-slate-900 shadow-[inset_3px_0_0_0_#6366f1]"
                          : "text-slate-600 hover:bg-slate-50",
                      ],
                      onClick: () => selectSession(session.id),
                    },
                    [
                      isEditing
                        ? h("input", {
                            ref: inputRef,
                            value: editingTitle.value,
                            class:
                              "min-w-0 flex-1 rounded-lg border border-indigo-300 bg-white px-2 py-1 text-sm text-slate-800 outline-none ring-2 ring-indigo-200",
                            onClick: (event: Event) => event.stopPropagation(),
                            onInput: (event: Event) => {
                              editingTitle.value = (event.target as HTMLInputElement).value;
                            },
                            onKeydown: (event: KeyboardEvent) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                commitRename();
                              } else if (event.key === "Escape") {
                                event.preventDefault();
                                cancelRename();
                              }
                            },
                            onBlur: commitRename,
                          })
                        : h(
                            "div",
                            { class: "min-w-0 flex-1 truncate font-medium" },
                            session.title,
                          ),
                      isEditing
                        ? null
                        : h(
                            "span",
                            { class: "shrink-0 text-[11px] text-slate-400" },
                            formatRelativeTime(session.updatedAt),
                          ),
                      h(
                        "button",
                        {
                          type: "button",
                          "data-session-menu": "",
                          class: [
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors",
                            "p-0 border-0 bg-transparent",
                            "hover:bg-white hover:text-slate-700",
                            menuOpen ? "bg-white text-slate-700 shadow-sm" : "",
                          ],
                          title: "更多操作",
                          onClick: (event: Event) => toggleMenu(session.id, event),
                        },
                        kebabIcon(),
                      ),
                    ],
                  );
                }),
          ),
          menuId.value && menuPos.value
            ? h(Teleport, { to: "body" }, [
                h(
                  "div",
                  {
                    "data-session-menu": "",
                    class:
                      "fixed z-[99999] min-w-[112px] overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.35)]",
                    style: {
                      top: `${menuPos.value.top}px`,
                      left: `${menuPos.value.left}px`,
                    },
                    onClick: (event: Event) => event.stopPropagation(),
                  },
                  pendingDeleteId.value === menuId.value
                    ? [
                        h("div", { class: "px-3 py-1.5 text-xs text-slate-500" }, "确认删除？"),
                        h(
                          "button",
                          {
                            type: "button",
                            class:
                              "block w-full px-3 py-1.5 text-left text-sm border-0 bg-transparent text-red-500 hover:bg-red-50",
                            onClick: (event: Event) => confirmDelete(menuId.value!, event),
                          },
                          "删除",
                        ),
                        h(
                          "button",
                          {
                            type: "button",
                            class:
                              "block w-full px-3 py-1.5 text-left text-sm border-0 bg-transparent text-slate-500 hover:bg-slate-50",
                            onClick: (event: Event) => {
                              event.stopPropagation();
                              pendingDeleteId.value = null;
                            },
                          },
                          "取消",
                        ),
                      ]
                    : [
                        h(
                          "button",
                          {
                            type: "button",
                            class:
                              "block w-full px-3 py-1.5 text-left text-sm border-0 bg-transparent text-slate-700 hover:bg-slate-50",
                            onClick: (event: Event) => {
                              const session = props.sessions.find((item) => item.id === menuId.value);
                              if (session) startRename(session, event);
                            },
                          },
                          "重命名",
                        ),
                        h(
                          "button",
                          {
                            type: "button",
                            class:
                              "block w-full px-3 py-1.5 text-left text-sm border-0 bg-transparent text-red-500 hover:bg-red-50",
                            onClick: (event: Event) => requestDelete(menuId.value!, event),
                          },
                          "删除",
                        ),
                      ],
                ),
              ])
            : null,
        ],
      );
  },
});

function kebabIcon() {
  return h(
    "svg",
    {
      viewBox: "0 0 20 20",
      fill: "currentColor",
      class: "h-4 w-4",
      "aria-hidden": "true",
    },
    [
      h("path", {
        d: "M10 6.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Zm0 5a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Zm0 5a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Z",
      }),
    ],
  );
}

function formatRelativeTime(iso: string): string {
  const timestamp = new Date(iso).getTime();
  if (Number.isNaN(timestamp)) return "";
  const now = Date.now();
  const diffMs = now - timestamp;
  if (diffMs < 60_000) return "刚刚";
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} 分钟前`;
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)} 小时前`;

  const date = new Date(timestamp);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfThatDay = new Date(date);
  startOfThatDay.setHours(0, 0, 0, 0);
  const dayDiff = Math.round(
    (startOfToday.getTime() - startOfThatDay.getTime()) / 86_400_000,
  );
  if (dayDiff === 1) return "昨天";
  if (dayDiff > 1 && dayDiff < 7) {
    return ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][date.getDay()];
  }
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${month}-${day}`;
}
