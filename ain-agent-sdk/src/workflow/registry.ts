import z from 'zod';
import { runMarketingAgent } from '@/graph/marketingAgent';
import { emailAgent } from '@/graph/emailAgent';
import { runRemoteControlWorkflow } from './remoteControl'; // 导入远程控制工作流

export const CHAT_WORKFLOW_NAME = 'chat'; // 普通问答工作流
export const MARKETING_AGENT_WORKFLOW_NAME = 'marketing_agent'; // 营销方案生成工作流
export const EMAIL_AGENT_WORKFLOW_NAME = 'email_agent'; // 邮件处理工作流
export const REMOTE_CONTROL_WORKFLOW_NAME = 'remote_control'; // 远程控制工作流

export const workflowNameSchema = z.enum([ // 工作流名称枚举
  CHAT_WORKFLOW_NAME,
  MARKETING_AGENT_WORKFLOW_NAME,
  EMAIL_AGENT_WORKFLOW_NAME,
  REMOTE_CONTROL_WORKFLOW_NAME,
]);

export type RegisteredWorkflowName = z.infer<typeof workflowNameSchema>;

export const chatWorkflowInputSchema = z.object({
  message: z.string().trim().min(1).describe('用户的原始聊天文本'),
});

export const marketingAgentInputSchema = z.object({
  userInput: z.string().trim().min(1).describe('用户提出的营销、调研、策划或投放需求'),
  threadId: z.string().trim().min(1).optional().describe('可选的 LangGraph thread id'),
  interactive: z.boolean().optional().describe('是否允许 CLI 交互式追问'),
  writeToLark: z.boolean().optional().describe('是否将最终营销方案写入飞书'),
});

export const emailAgentInputSchema = z.object({
  emailContent: z.string().trim().min(1).describe('需要处理的邮件正文'),
  senderEmail: z.string().trim().min(1).describe('发件人邮箱或身份标识'),
  emailId: z.string().trim().min(1).describe('邮件唯一 ID'),
  subject: z.string().trim().optional().describe('邮件主题'),
  senderName: z.string().trim().optional().describe('发件人名称'),
  receivedAt: z.string().optional().describe('邮件接收时间'),
  customerHistory: z.record(z.string(), z.any()).optional().describe('客户历史信息'),
  customeHistory: z.record(z.string(), z.any()).optional().describe('兼容旧字段名，建议改用 customerHistory'),
  threadId: z.string().trim().min(1).optional().describe('可选的 LangGraph thread id'),
});

// 远程控制工作流输入参数 schema
export const remoteControlInputSchema = z.object({
  message: z.string().trim().min(1).describe('用户对当前页面的自然语言请求'),
  sessionId: z.string().trim().min(1).describe('Remote session id'),
  pageContext: z.object({
    pageKey: z.string().trim().min(1),
    pageTitle: z.string().trim().min(1),
    routeName: z.string().optional(),
    path: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }),
  tools: z.array(z.object({
    name: z.string().trim().min(1),
    description: z.string().trim().min(1),
    permission: z.enum(['read', 'write', 'dangerous']),
    riskLevel: z.enum(['low', 'medium', 'high']),
  })),
  toolResults: z.array(z.object({ // 工具执行结果
    requestId: z.string().trim().min(1),
    toolName: z.string().trim().min(1),
    status: z.enum(['success', 'error', 'confirmation_required']),
    result: z.unknown().optional(),
    error: z.object({
      code: z.string(),
      message: z.string(),
    }).optional(),
  })),
});

export type ChatWorkflowInput = z.infer<typeof chatWorkflowInputSchema>;
export type MarketingAgentInput = z.infer<typeof marketingAgentInputSchema>;
export type EmailAgentInput = z.infer<typeof emailAgentInputSchema>;
export type RemoteControlWorkflowInput = z.infer<typeof remoteControlInputSchema>;

export type WorkflowDefinition<
  TName extends RegisteredWorkflowName = RegisteredWorkflowName,
  TInput = unknown,
  TResult = unknown,
> = {
  name: TName;
  description: string;
  inputSchema: z.ZodType<TInput>;
  requiresReview: boolean;
  supportsStreaming: boolean;
  run: (input: TInput) => Promise<TResult>;
};

const createThreadId = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export const workflowRegistry = { // 工作流注册表
  [CHAT_WORKFLOW_NAME]: {
    name: CHAT_WORKFLOW_NAME,
    description: '普通问答、解释概念、闲聊、代码或知识类问题。该工作流由服务层继续使用聊天模型流式执行。',
    inputSchema: chatWorkflowInputSchema,
    requiresReview: false,
    supportsStreaming: true,
    run: async (input: ChatWorkflowInput) => input.message,
  },
  [MARKETING_AGENT_WORKFLOW_NAME]: {
    name: MARKETING_AGENT_WORKFLOW_NAME,
    description: '生成营销方案、市场调研、种草方案、投放策略、平台内容策略等完整营销产出。',
    inputSchema: marketingAgentInputSchema,
    requiresReview: false,
    supportsStreaming: false,
    run: async (input: MarketingAgentInput) => runMarketingAgent(input.userInput, {
      threadId: input.threadId,
      interactive: input.interactive,
      writeToLark: input.writeToLark,
    }),
  },
  [EMAIL_AGENT_WORKFLOW_NAME]: {
    name: EMAIL_AGENT_WORKFLOW_NAME,
    description: '处理结构化邮件：分类邮件意图、检索资料、生成回复草稿，并在高风险场景进入人工审核。',
    inputSchema: emailAgentInputSchema,
    requiresReview: true,
    supportsStreaming: false,
    run: async ({ threadId, ...input }: EmailAgentInput) =>
      emailAgent.invoke(input, {
        configurable: {
          thread_id: threadId ?? createThreadId('email'),
        },
      }),
  },
  [REMOTE_CONTROL_WORKFLOW_NAME]: {
    name: REMOTE_CONTROL_WORKFLOW_NAME,
    description: '根据当前页面上下文和 Remote tools 结果，回答或协助操作当前页面。',
    inputSchema: remoteControlInputSchema,
    requiresReview: true,
    supportsStreaming: false,
    run: runRemoteControlWorkflow,
  },
} satisfies Record<RegisteredWorkflowName, WorkflowDefinition<RegisteredWorkflowName, any>>;

export type WorkflowRegistry = typeof workflowRegistry;

export function getWorkflowDefinition<TName extends RegisteredWorkflowName>(
  name: TName,
): WorkflowRegistry[TName] {
  return workflowRegistry[name];
}
