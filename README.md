# AIN Framework SDKs

This workspace contains independently publishable npm packages:

- `@ain-framework/web-mcp-sdk`
- `@ain-framework/remote-chat-sdk`
- `@ain-framework/ain-agent-sdk`

Build and inspect packages before publishing:

```bash
pnpm install
pnpm build
pnpm pack:dry-run
```

Publish in this order: `web-mcp-sdk`, `remote-chat-sdk`, then `ain-agent-sdk`.
