import { MultiServerMCPClient } from '@langchain/mcp-adapters'; // 多服务器 MCP 客户端：用于调用飞书 MCP 工具
import { getTenantAccessToken } from '@/utils/lark';

export async function getLarkClient() {
  const tenantAccessToken = await getTenantAccessToken();
  if (!tenantAccessToken) {
    throw new Error('Failed to get tenant access token');
  }
  return new MultiServerMCPClient({
    lark: {
      transport: 'http',
      url: 'https://mcp.feishu.cn/mcp',
      headers: {
        'Content-Type': 'application/json',
        'X-Lark-MCP-TAT': tenantAccessToken,
        'X-Lark-MCP-Allowed-Tools': 'create-doc,search-doc,fetch-doc,update-doc,list-docs',
      },
    },
  });
}
