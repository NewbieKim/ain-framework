# @ain-framework/web-mcp-sdk

Browser-side MCP-style tool registry and JSON-RPC transport primitives.

## Install

```bash
pnpm add @ain-framework/web-mcp-sdk
```

## Usage

```ts
import { WebMcpServer, z } from "@ain-framework/web-mcp-sdk";
```

`z` is re-exported from Zod for convenience. Register tools with `RemoteToolRegistry`, then connect a `WebMcpServer` and `WebMcpClient` using `createMessageChannelTransportPair`. Tool permissions are `read`, `write`, and `dangerous`; risk levels are `low`, `medium`, and `high`.
