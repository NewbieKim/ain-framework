# @ain-framework/remote-chat-sdk

Vue 3 Remote Chat UI components.

## Install

```bash
pnpm add @ain-framework/remote-chat-sdk @ain-framework/web-mcp-sdk
```

## Usage

```ts
import { RemoteProvider } from "@ain-framework/remote-chat-sdk";
import "@ain-framework/remote-chat-sdk/style.css";
```

`RemoteProvider` requires `apiBaseUrl`, `pageContextProvider`, and a `WebMcpClient` passed as `toolClient`. The backend must provide `/api/remote/sessions` and `/api/remote/chat`. Vue is a peer dependency and must be installed by the host application.
