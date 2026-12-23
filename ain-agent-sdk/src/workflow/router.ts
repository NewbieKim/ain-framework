import z from 'zod'; // 导入 zod 库，用于定义和验证数据结构
import { booleanLikeSchema, deepseek_chat_llm, normalizeBooleanLike } from '@/model/deepseek';
import {
  CHAT_WORKFLOW_NAME,
  MARKETING_AGENT_WORKFLOW_NAME,
  REMOTE_CONTROL_WORKFLOW_NAME,
  workflowNameSchema,
  EMAIL_AGENT_WORKFLOW_NAME,
  type RegisteredWorkflowName,
} from './registry';

export const ROUTER_CONFIDENCE_THRESHOLD = 0.65;

// 默认允许路由到的工作流列表
const DEFAULT_ALLOWED_WORKFLOWS: RegisteredWorkflowName[] = [
  CHAT_WORKFLOW_NAME,
  MARKETING_AGENT_WORKFLOW_NAME,
];

export const routerInputSchema = z.object({
  message: z.string().trim().min(1).describe('用户自然语言输入'),
  allowedWorkflows: z.array(workflowNameSchema).optional().describe('本次允许路由到的工作流列表'),
});

// 路由决策结果 schema
export const routerDecisionSchema = z.object({
  workflow: workflowNameSchema.describe('最终选择的工作流名称'),
  confidence: z.number().min(0).max(1).describe('0 到 1 的路由置信度'),
  reason: z.string().describe('简短说明为什么选择该工作流'),
  input: z
    .object({
      message: z.string().optional().describe('chat 工作流使用的原始消息'),
      userInput: z.string().optional().describe('marketing_agent 使用的营销需求'),
      emailContent: z.string().optional().describe('email_agent 使用的邮件正文'),
      senderEmail: z.string().optional().describe('email_agent 使用的发件人邮箱'),
      emailId: z.string().optional().describe('email_agent 使用的邮件 ID'),
      sessionId: z.string().optional().describe('remote_control 使用的 Remote session id'),
    })
    .describe('传给目标工作流的结构化入参'),
  missingFields: z.array(z.string()).describe('目标工作流还缺少的关键字段，没有则返回空数组'),
  shouldAskClarification: booleanLikeSchema.describe('是否建议先追问用户补充信息'),
});

export type RouterInput = z.infer<typeof routerInputSchema>; // 从 Schema 自动推导出原始类型
type RouterDecisionRaw = z.infer<typeof routerDecisionSchema>;
export type RouterDecision = Omit<RouterDecisionRaw, 'shouldAskClarification'> & {
  shouldAskClarification: boolean;
}; // 用 Omit 删掉原始类型里的 shouldAskClarification, 并添加 shouldAskClarification 字段,重新定义为严格布尔值,最终对外暴露的 RouterDecision 类型更严谨

export type RouteUserMessageOptions = {
  allowedWorkflows?: RegisteredWorkflowName[];
  confidenceThreshold?: number;
};

const routerModel = deepseek_chat_llm.withStructuredOutput(routerDecisionSchema);

function getAllowedWorkflows(allowedWorkflows?: RegisteredWorkflowName[]) {
  return allowedWorkflows?.length ? allowedWorkflows : DEFAULT_ALLOWED_WORKFLOWS;
}

function createChatDecision(message: string, reason: string, confidence = 1): RouterDecision {
  return {
    workflow: CHAT_WORKFLOW_NAME,
    confidence,
    reason,
    input: {
      message,
    },
    missingFields: [],
    shouldAskClarification: false,
  };
}

// 构建路由器提示词
function buildRouterPrompt(message: string, allowedWorkflows: RegisteredWorkflowName[]) {
  return `
你是 Business Template 的工作流路由器。请把用户自然语言输入路由到最合适的工作流，只能从允许列表中选择。

允许工作流：
${allowedWorkflows.map((name) => `- ${name}`).join('\n')}

工作流说明：
- chat：普通问答、解释概念、闲聊、代码或知识类问题；以及无法高置信度判断的请求。
- marketing_agent：营销方案、市场调研、种草方案、小红书/抖音/B站内容策略、投放策略、品牌推广、新品上市策划等完整营销产出。
- email_agent：结构化邮件处理，仅当允许列表包含 email_agent，且用户明确提供邮件正文、发件人、邮件 ID 等处理上下文时选择。
- remote_control：查询或操作当前页面、当前列表、当前筛选条件、当前路由、页面表格摘要等 Remote 页面遥控类请求。

判定规则：
1. 如果请求只是“解释/介绍/是什么/怎么用”等普通问答，选择 chat。
2. 如果请求要求生成营销方案、营销策划、市场调研、种草方案、投放计划或平台内容策略，选择 marketing_agent。
3. 对“帮我做一个营销方案”这类信息不足但营销意图明确的请求，也选择 marketing_agent，并在 missingFields 中列出缺失信息。
4. 如果用户明确提到“当前页面/当前列表/当前筛选/当前表格/这个页面/页面信息”，且 remote_control 在允许列表中，选择 remote_control。
5. 如果不确定，或者目标工作流不在允许列表中，选择 chat。
6. confidence 低于 0.65 的情况应主动选择 chat。
7. input 必须尽量填充目标工作流需要的字段：chat 使用 message，marketing_agent 使用 userInput，email_agent 使用 emailContent/senderEmail/emailId，remote_control 使用 message。

用户输入：
${message}
`;
}

// 规范化路由决策
function normalizeRouterDecision(
  message: string,
  rawDecision: RouterDecisionRaw,
  allowedWorkflows: RegisteredWorkflowName[],
  confidenceThreshold: number,
): RouterDecision {
  const decision: RouterDecision = {
    ...rawDecision,
    shouldAskClarification: normalizeBooleanLike(rawDecision.shouldAskClarification),
  };

  if (!allowedWorkflows.includes(decision.workflow)) {
    return createChatDecision(message, `工作流 ${decision.workflow} 不在允许列表中，降级为普通聊天`, 0);
  }

  // 置信度低于阈值，降级为普通聊天
  if (decision.confidence < confidenceThreshold) {
    return createChatDecision(message, `路由置信度 ${decision.confidence} 低于阈值 ${confidenceThreshold}，降级为普通聊天`, decision.confidence);
  }

  if (decision.workflow === CHAT_WORKFLOW_NAME) {
    // 如果是 chat 工作流，则返回决策结果
    return {
      ...decision,
      input: {
        ...decision.input,
        message: decision.input.message ?? message,
      },
    };
  }

  if (decision.workflow === MARKETING_AGENT_WORKFLOW_NAME) {
    // 如果是 marketing_agent 工作流，则返回决策结果
    return {
      ...decision,
      input: {
        ...decision.input,
        userInput: decision.input.userInput ?? message,
      },
    };
  }

  if (decision.workflow === REMOTE_CONTROL_WORKFLOW_NAME) {
    return {
      ...decision,
      input: {
        ...decision.input,
        message: decision.input.message ?? message,
      },
    };
  }

  // 如果是 email_agent 工作流，则返回决策结果
  if (decision.workflow === EMAIL_AGENT_WORKFLOW_NAME) {
    return {
      ...decision,
      input: {
        ...decision.input,
        emailContent: decision.input.emailContent ?? message,
      },
    };
  }

  return decision;
}

export async function routeUserMessage(
  message: string,
  options?: RouteUserMessageOptions,
): Promise<RouterDecision> {
  const parsedInput = routerInputSchema.parse({
    message,
    allowedWorkflows: options?.allowedWorkflows,
  });
  const allowedWorkflows = getAllowedWorkflows(parsedInput.allowedWorkflows);
  const confidenceThreshold = options?.confidenceThreshold ?? ROUTER_CONFIDENCE_THRESHOLD;

  try {
    const decision = await routerModel.invoke(buildRouterPrompt(parsedInput.message, allowedWorkflows));
    return normalizeRouterDecision(parsedInput.message, decision, allowedWorkflows, confidenceThreshold); // 拿到路由决策结果后，进行规范化
  } catch (error) {
    console.error('[WorkflowRouter] 路由失败，降级为普通聊天:', error);
    return createChatDecision(parsedInput.message, '路由执行失败，降级为普通聊天', 0); // 路由执行失败，降级为普通聊天,返回普通聊天决策
  }
}

// 回调路由器，用于在路由器执行失败时，降级为普通聊天
export async function routeUserMessageWithFallback(
  input: RouterInput,
  options?: Pick<RouteUserMessageOptions, 'confidenceThreshold'>,
): Promise<RouterDecision> {
  return routeUserMessage(input.message, {
    allowedWorkflows: input.allowedWorkflows,
    confidenceThreshold: options?.confidenceThreshold,
  });
}
