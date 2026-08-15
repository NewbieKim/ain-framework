/** @type {import('tailwindcss').Config} */
export default {
  content: ["./src/**/*.{ts,vue}"],
  // SDK 只管自己组件的样式，不污染业务系统。业务系统自己装 Tailwind 时互不干扰。
  corePlugins: {
    preflight: false, // 不重置业务系统全局样式
  },
  theme: {
    extend: {
      colors: {
        // 用 CSS 变量做主题，业务系统可覆盖
        chat: {
          bg: "var(--chat-bg, #ffffff)",
          surface: "var(--chat-surface, #f9fafb)",
          border: "var(--chat-border, #e5e7eb)",
          text: "var(--chat-text, #111827)",
          muted: "var(--chat-muted, #6b7280)",
          user: "var(--chat-user, #3b82f6)",
          assistant: "var(--chat-assistant, #111827)",
        },
      },
    },
  },
  plugins: [],
};
