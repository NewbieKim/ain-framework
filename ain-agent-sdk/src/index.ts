export { deepseek_chat_llm, deepseek_llm, normalizeBooleanLike, planner } from './model/deepseek'; // 模型：内部已经封装好，直接导出即可
export { openai_llm } from './model/openai';
// 图谱：内部已经封装好的子agent，直接导出即可
export { marketingAgent, runMarketingAgent } from './graph/marketingAgent';
export {
  emailAgent,
  configureEmailAgent,
  createDefaultEmailAgentHooks,
  resetEmailAgentHooks,
  seedEmailMailbox,
  getLocalTicket,
  getSentReplies,
  type EmailAgentHooks,
} from './graph/emailAgent';
export { runDeepResearch } from './graph/research';
export { runWriterAgent, writeFinalPlanToLark } from './graph/writer';
export {
  CHAT_WORKFLOW_NAME,
  EMAIL_AGENT_WORKFLOW_NAME,
  MARKETING_AGENT_WORKFLOW_NAME,
  REMOTE_CONTROL_WORKFLOW_NAME,
  workflowRegistry,
  getWorkflowDefinition,
  workflowNameSchema,
  chatWorkflowInputSchema,
  marketingAgentInputSchema,
  emailAgentInputSchema,
  remoteControlInputSchema,
} from './workflow/registry'; // 工作流注册表：注册了所有子工作流
export { runRemoteControlWorkflow } from './workflow/remoteControl'; // 远程控制工作流：远程控制工具的执行
export {
  ROUTER_CONFIDENCE_THRESHOLD,
  routeUserMessage,
  routeUserMessageWithFallback,
  routerInputSchema,
  routerDecisionSchema,
} from './workflow/router'; // 路由器: 根据用户消息选择最合适的子工作流

export type {
  PlannerOutputType,
} from './model/deepseek';
export type {
  RunMarketingAgentOptions,
} from './graph/marketingAgent';
export type {
  ChatWorkflowInput,
  EmailAgentInput,
  MarketingAgentInput,
  RemoteControlWorkflowInput,
  RegisteredWorkflowName,
  WorkflowDefinition,
  WorkflowRegistry,
} from './workflow/registry';
export type { RouterDecision, RouterInput } from './workflow/router';
export type {
  RemoteAgentPageContext,
  RemoteAgentToolDefinition,
  RemoteAgentToolResult,
  RemoteControlInput,
} from './tools/remote/types';
