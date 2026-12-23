import { START, END, StateGraph, MemorySaver, Command, interrupt } from '@langchain/langgraph';
import { createAgent } from 'langchain';
import { deepseek_chat_llm, deepseek_llm } from '@/model/deepseek';
import { getLarkClient } from '@/mcp/lark';
import z from 'zod';

/** 邮件分类的结构化输出 */
const EmailClassificationSchema = z.object({
  intent: z.enum(['question', 'bug', 'billing', 'feature', 'complex']),
  urgency: z.enum(['low', 'medium', 'high', 'critical']),
  topic: z.string(),
  summary: z.string(),
});

type EmailClassification = z.infer<typeof EmailClassificationSchema>;

/** 邮件 Agent 状态定义 */
const EmailStateDefinition = z.object({
  emailContent: z.string(),
  senderEmail: z.string(),
  emailId: z.string(),
  subject: z.string().optional(),
  senderName: z.string().optional(),
  receivedAt: z.string().optional(),
  classification: EmailClassificationSchema.optional(), // 邮件分类结果
  customerHistory: z.record(z.string(), z.any()).optional(),
  customeHistory: z.record(z.string(), z.any()).optional(), // 兼容旧字段名
  searchResults: z.array(z.string()).optional(),
  searchResult: z.array(z.string()).optional(), // 兼容旧输出字段名
  ticketId: z.string().optional(),
  responseText: z.string().optional(),
  draftResponse: z.string().optional(), // 兼容旧输出字段名
  sendStatus: z.enum(['pending', 'sent', 'failed', 'skipped']).optional(),
  sendError: z.string().optional(),
  error: z.string().optional(),
});

type State = z.infer<typeof EmailStateDefinition>;

/** 本地收件箱中的邮件字段 */
type StoredEmail = Partial<Pick<State, 'emailContent' | 'senderEmail' | 'subject' | 'senderName' | 'receivedAt'>>;

/** 邮件 Agent 的外部集成点：可接入真实邮件、知识库、工单和发送服务 */
export type EmailAgentHooks = {
  fetchEmail?: (emailId: string) => Promise<StoredEmail>;
  searchKnowledgeBase?: (query: string, context: { emailId: string; senderEmail: string; emailContent: string }) => Promise<string[]>;
  createBugTicket?: (payload: { emailId: string; senderEmail: string; emailContent: string; classification: EmailClassification }) => Promise<string>;
  sendReply?: (payload: { emailId: string; senderEmail: string; responseText: string; ticketId?: string }) => Promise<unknown>;
};

/** 本地收件箱 / 工单 / 已发送回复：无外部服务时的默认实现存储 */
const localMailbox = new Map<string, StoredEmail>();
const localTickets = new Map<string, {
  ticketId: string;
  emailId: string;
  senderEmail: string;
  emailContent: string;
  classification: EmailClassification;
  createdAt: string;
}>();
const localSentReplies: Array<{
  emailId: string;
  senderEmail: string;
  responseText: string;
  ticketId?: string;
  sentAt: string;
}> = [];

function stringifyToolResult(result: unknown): string {
  if (typeof result === 'string') return result;
  if (result == null) return '';
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}

/** 把飞书 / 工具返回值规整成知识片段列表 */
function parseKnowledgeSnippets(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const record = item as Record<string, unknown>;
          const title = typeof record.title === 'string' ? record.title : '';
          const content = typeof record.content === 'string'
            ? record.content
            : typeof record.summary === 'string'
              ? record.summary
              : typeof record.text === 'string'
                ? record.text
                : stringifyToolResult(item);
          return title ? `${title}：${content}` : content;
        }
        return String(item);
      })
      .filter((text) => text.trim().length > 0);
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      return parseKnowledgeSnippets(JSON.parse(trimmed));
    } catch {
      return trimmed.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    }
  }

  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    if (Array.isArray(record.results)) return parseKnowledgeSnippets(record.results);
    if (Array.isArray(record.docs)) return parseKnowledgeSnippets(record.docs);
    if (Array.isArray(record.items)) return parseKnowledgeSnippets(record.items);
    const text = stringifyToolResult(raw);
    return text ? [text] : [];
  }

  return [];
}

async function findLarkTool(namePattern: RegExp) {
  const larkClient = await getLarkClient();
  const tools = await larkClient.getTools('lark');
  return tools.find((tool) => namePattern.test(tool.name));
}

/** 尝试多种常见参数名调用飞书搜索工具 */
async function invokeLarkSearchTool(query: string): Promise<unknown> {
  const searchTool = await findLarkTool(/search/i);
  if (!searchTool) {
    throw new Error('飞书 MCP 未提供文档搜索工具');
  }

  const attempts: Record<string, string>[] = [
    { query },
    { search_key: query },
    { keyword: query },
    { q: query },
  ];

  let lastError: unknown;
  for (const args of attempts) {
    try {
      return await searchTool.invoke(args);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** 默认回调：按邮件 ID 从本地收件箱补全邮件信息 */
async function defaultFetchEmail(emailId: string): Promise<StoredEmail> {
  const stored = localMailbox.get(emailId);
  if (!stored) {
    console.log(`[邮件Hooks] 本地收件箱未找到 ${emailId}，继续使用调用方传入内容`);
    return {};
  }
  console.log(`[邮件Hooks] 从本地收件箱读取邮件 ${emailId}`);
  return { ...stored };
}

/** 默认回调：飞书文档知识库检索；失败时回退本地 FAQ */
async function defaultSearchKnowledgeBase(
  query: string,
  context: { emailId: string; senderEmail: string; emailContent: string },
): Promise<string[]> {
  console.log(`[邮件Hooks] 检索知识库：${query}`);

  try {
    const raw = await invokeLarkSearchTool(query);
    const snippets = parseKnowledgeSnippets(raw);
    if (snippets.length > 0) {
      console.log(`[邮件Hooks] 飞书知识库命中 ${snippets.length} 条`);
      return snippets.slice(0, 8);
    }
  } catch (error) {
    console.warn('[邮件Hooks] 飞书知识库检索失败，使用本地 FAQ：', error);
  }

  return [
    `本地 FAQ：关于「${query}」的常见问题与处理建议`,
    `本地手册：客户来信（${context.senderEmail}）可先确认账号与复现步骤`,
    `本地流程：优先给出可执行步骤，信息不足时说明会继续跟进`,
  ];
}

/** 默认回调：创建本地缺陷工单，并尽量同步到飞书文档 */
async function defaultCreateBugTicket(payload: {
  emailId: string;
  senderEmail: string;
  emailContent: string;
  classification: EmailClassification;
}): Promise<string> {
  const ticketId = `BUG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  localTickets.set(ticketId, {
    ticketId,
    ...payload,
    createdAt: new Date().toISOString(),
  });
  console.log(`[邮件Hooks] 已创建本地缺陷工单 ${ticketId}`);

  try {
    const larkClient = await getLarkClient();
    const tools = await larkClient.getTools('lark');
    const agent = createAgent({
      model: deepseek_chat_llm,
      tools,
      checkpointer: new MemorySaver(),
    });
    const prompt = `请使用飞书文档工具创建一篇缺陷工单文档。
文档标题：${ticketId} ${payload.classification.topic}
正文内容如下：

工单号：${ticketId}
邮件 ID：${payload.emailId}
发件人：${payload.senderEmail}
意图：${payload.classification.intent}
紧急程度：${payload.classification.urgency}
主题：${payload.classification.topic}
摘要：${payload.classification.summary}

原始邮件：
${payload.emailContent}
`;
    await agent.invoke(
      { messages: prompt },
      { configurable: { thread_id: `bug-ticket-${ticketId}` } },
    );
    console.log(`[邮件Hooks] 缺陷工单已同步到飞书文档：${ticketId}`);
  } catch (error) {
    console.warn('[邮件Hooks] 同步飞书工单文档失败，继续使用本地工单号：', error);
  }

  return ticketId;
}

/** 默认回调：记录回复并标记为已发送（演示环境；生产请用 configureEmailAgent 覆盖） */
async function defaultSendReply(payload: {
  emailId: string;
  senderEmail: string;
  responseText: string;
  ticketId?: string;
}): Promise<{ status: 'sent'; sentAt: string }> {
  const sentAt = new Date().toISOString();
  localSentReplies.push({ ...payload, sentAt });
  const preview = payload.responseText.trim().replace(/\s+/g, ' ').slice(0, 60);
  console.log(
    `[邮件Hooks] 已记录并模拟发送回复 → ${payload.senderEmail}` +
      (payload.ticketId ? `（工单 ${payload.ticketId}）` : '') +
      `：${preview}...`,
  );
  return { status: 'sent', sentAt };
}

/** 创建一套可直接跑通的默认 Hooks（飞书知识库/工单 + 本地邮件收发） */
export function createDefaultEmailAgentHooks(): EmailAgentHooks {
  return {
    fetchEmail: defaultFetchEmail,
    searchKnowledgeBase: defaultSearchKnowledgeBase,
    createBugTicket: defaultCreateBugTicket,
    sendReply: defaultSendReply,
  };
}

/** 向本地收件箱写入邮件，便于只传 emailId 时由 fetchEmail 补全 */
export function seedEmailMailbox(emailId: string, email: StoredEmail): void {
  localMailbox.set(emailId, { ...email });
}

/** 查询本地缺陷工单 */
export function getLocalTicket(ticketId: string) {
  return localTickets.get(ticketId);
}

/** 查询本地已发送回复记录 */
export function getSentReplies() {
  return [...localSentReplies];
}

let emailHooks: EmailAgentHooks = createDefaultEmailAgentHooks();

/** 配置邮件 Agent 的外部服务接入点（会与现有 hooks 浅合并） */
export function configureEmailAgent(hooks: EmailAgentHooks): void {
  emailHooks = { ...emailHooks, ...hooks };
}

/** 重置为默认 Hooks（测试或演示场景） */
export function resetEmailAgentHooks(): void {
  emailHooks = createDefaultEmailAgentHooks();
}

// 默认分类结果
const FALLBACK_CLASSIFICATION: EmailClassification = {
  intent: 'question',
  urgency: 'medium',
  topic: 'general',
  summary: '自动分类失败，按普通问题处理。',
};

const memory = new MemorySaver();

async function readEmail(state: State): Promise<Partial<State>> {
  console.log(`[邮件Agent] 读取邮件 ${state.emailId}，发件人：${state.senderEmail}`);

  const update: Partial<State> = {};

  // 如果配置了 fetchEmail，可以用邮件 ID 从真实邮箱服务补全邮件信息
  if (emailHooks.fetchEmail) {
    try {
      const fetched = await emailHooks.fetchEmail(state.emailId);
      if (fetched?.emailContent) update.emailContent = fetched.emailContent;
      if (fetched?.senderEmail) update.senderEmail = fetched.senderEmail;
      if (fetched?.subject) update.subject = fetched.subject;
      if (fetched?.senderName) update.senderName = fetched.senderName;
      if (fetched?.receivedAt) update.receivedAt = fetched.receivedAt;
    } catch (error) {
      console.warn('[邮件Agent] 读取邮件失败，继续使用传入的邮件内容：', error);
    }
  }

  // 兼容旧字段名：调用方传 customeHistory 时统一转成 customerHistory
  if (state.customeHistory) {
    update.customerHistory = state.customeHistory;
  }

  return update;
}

async function classifyEmail(state: State): Promise<Command> {
  console.log('[邮件Agent] 正在分类邮件意图和紧急程度...');
  const outputStructure = deepseek_chat_llm.withStructuredOutput(EmailClassificationSchema);

  const metaParts = [state.senderEmail, state.subject, state.senderName, state.receivedAt]
    .filter(Boolean)
    .join(' | ');

  const prompt = `
请分析下面的客户邮件，并输出结构化分类结果。

邮件基本信息：${metaParts}
邮件内容：
${state.emailContent}

请输出：
- intent：question（普通问题）、bug（缺陷/BUG）、billing（账单/扣费）、feature（功能建议）、complex（复杂技术问题）
- urgency：low（低）、medium（中）、high（高）、critical（紧急）
- topic：与本邮件相关的产品、功能或主题关键词
- summary：用一句话概括客户诉求
  `;

  let classification: EmailClassification;
  try {
    classification = await outputStructure.invoke(prompt);
  } catch (error) {
    console.error('[邮件Agent] 邮件分类失败：', error);
    classification = FALLBACK_CLASSIFICATION;
  }

  console.log('[邮件Agent] 分类结果：', classification);

  let nextNode: 'search_docs' | 'bug_tracking';
  if (classification.intent === 'bug') {
    nextNode = 'bug_tracking';
  } else {
    nextNode = 'search_docs';
  }

  return new Command({
    update: { classification },
    goto: nextNode,
  });
}

async function searchDocs(state: State): Promise<Command> {
  const classification = state.classification ?? FALLBACK_CLASSIFICATION;
  console.log('[邮件Agent] 正在检索知识库...');

  const query = `${classification.intent} ${classification.topic}`;
  let searchResults: string[];

  if (emailHooks.searchKnowledgeBase) {
    try {
      // 调用知识库检索服务
      searchResults = await emailHooks.searchKnowledgeBase(query, {
        emailId: state.emailId,
        senderEmail: state.senderEmail,
        emailContent: state.emailContent,
      });
    } catch (error) {
      console.error('[邮件Agent] 知识库检索失败，使用本地默认资料：', error);
      searchResults = [];
    }
  } else {
    // 未配置知识库服务时使用本地模拟检索，便于直接跑通流程
    searchResults = [
      `文档资料：关于「${classification.topic}」的基础说明（${query}）`,
      `FAQ：与「${classification.intent}」相关的常见问题`,
      `知识库文章：处理「${classification.intent}」请求的标准流程`,
    ];
  }

  if (searchResults.length === 0) {
    searchResults = ['知识库检索暂无可用结果，请结合人工经验处理该邮件。'];
  }

  console.log(`[邮件Agent] 检索完成，找到 ${searchResults.length} 条资料`);
  return new Command({
    update: { searchResults, searchResult: searchResults },
    goto: 'write_response',
  });
}

async function bugTracking(state: State): Promise<Command> {
  const classification = state.classification ?? FALLBACK_CLASSIFICATION;
  let ticketId = '';

  // 创建缺陷工单
  if (emailHooks.createBugTicket) {
    try {
      ticketId = await emailHooks.createBugTicket({
        emailId: state.emailId,
        senderEmail: state.senderEmail,
        emailContent: state.emailContent,
        classification,
      });
    } catch (error) {
      console.error('[邮件Agent] 创建工单失败，使用本地临时工单号：', error);
      ticketId = '';
    }
  }

  ticketId = ticketId || `BUG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  console.log(`[邮件Agent] 创建缺陷工单：${ticketId}`);

  const searchResults = [
    `缺陷工单已创建：${ticketId}`,
    `缺陷描述：${classification.summary || state.emailContent.slice(0, 120)}`,
  ];

  return new Command({
    update: { ticketId, searchResults, searchResult: searchResults },
    goto: 'write_response',
  });
}

async function writeResponse(state: State): Promise<Command> {
  console.log('[邮件Agent] 正在生成回复草稿...');
  const classification = state.classification ?? FALLBACK_CLASSIFICATION;
  const contextSections: string[] = [];

  const searchResults = state.searchResults ?? state.searchResult;
  if (searchResults?.length) {
    const formattedDocs = searchResults.map((doc) => `- ${doc}`).join('\n');
    contextSections.push(`相关资料：\n${formattedDocs}`);
  }

  const customerHistory = state.customerHistory ?? state.customeHistory;
  if (customerHistory) {
    const historyText = Object.entries(customerHistory)
      .map(([key, value]) => `- ${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
      .join('\n');
    contextSections.push(`客户历史信息：\n${historyText}`);
  }

  const draftPrompt = `
请根据以下信息为客户撰写一封回复邮件草稿。

原始客户邮件：
${state.emailContent}

邮件意图：${classification.intent}
紧急程度：${classification.urgency}
主题：${classification.topic}

${contextSections.join('\n\n')}

写作要求：
- 语气专业、礼貌、体贴，使用中文回复
- 针对客户的具体问题给出清晰答复，不要泛泛而谈
- 回复简洁，避免冗长
- 如果检索结果中有相关步骤，请直接引用
- 如果已经创建工单，请在回复中告知客户工单号
- 不要编造事实；信息不足时说明会进一步核实
- 不要承诺未经确认的退款、补偿或产品功能
  `;

  let responseText: string;
  let error: string | undefined;
  try {
    const response = await deepseek_llm.invoke(draftPrompt);
    responseText = typeof response.content === 'string'
      ? response.content
      : JSON.stringify(response.content ?? '');
  } catch (err) {
    console.error('[邮件Agent] 生成回复失败：', err);
    responseText = '生成回复草稿失败，请人工处理该邮件。';
    error = err instanceof Error ? err.message : String(err);
  }

  const needsReview =
    classification.urgency === 'high' ||
    classification.urgency === 'critical' ||
    classification.intent === 'complex' ||
    classification.intent === 'billing';

  const nextNode = needsReview ? 'human_review' : 'send_reply';
  console.log(`[邮件Agent] 回复草稿已生成（${responseText.length} 字），下一步：${nextNode}`);

  return new Command({
    update: {
      responseText,
      draftResponse: responseText,
      error: error ?? undefined,
    },
    goto: nextNode,
  });
}

function humanReview(state: State): Command {

  const classification = state.classification ?? FALLBACK_CLASSIFICATION; // 邮件分类结果

  // interrupt 必须最先执行；重新恢复时会从这里继续
  const humanDecision = interrupt({
    emailId: state.emailId,
    senderEmail: state.senderEmail,
    originalEmail: state.emailContent,
    classification,
    ticketId: state.ticketId,
    draftResponse: state.responseText ?? state.draftResponse ?? '',
    action: '请审核并决定是否批准或修改回复草稿',
    instructions: '返回 { approved: true, editedResponse?: string } 表示批准发送；返回 { approved: false } 表示拒绝并停止自动发送。',
  }) as { approved?: boolean; editedResponse?: string };

  if (humanDecision?.approved !== true) {
    console.log('[邮件Agent] 人工未批准，停止自动发送');
    return new Command({
      update: { sendStatus: 'skipped' },
      goto: END,
    });
  }

  const finalResponse = humanDecision.editedResponse?.trim() || state.responseText || state.draftResponse;
  if (!finalResponse?.trim()) {
    console.log('[邮件Agent] 人工审核通过但没有可发送内容，跳过发送');
    return new Command({
      update: { sendStatus: 'skipped', error: '人工审核未提供可发送的回复内容。' },
      goto: END,
    });
  }

  return new Command({
    update: {
      responseText: finalResponse,
      draftResponse: finalResponse,
    },
    goto: 'send_reply',
  });
}

async function sendReply(state: State): Promise<Partial<State>> {
  const responseText = state.responseText ?? state.draftResponse;
  if (!responseText?.trim()) {
    console.log('[邮件Agent] 无回复内容，跳过发送');
    return { sendStatus: 'skipped', sendError: '无回复内容。' };
  }

  const preview = responseText.trim().replace(/\s+/g, ' ').slice(0, 60);

  if (emailHooks.sendReply) {
    try {
      await emailHooks.sendReply({
        emailId: state.emailId,
        senderEmail: state.senderEmail,
        responseText,
        ticketId: state.ticketId,
      });
      console.log(`[邮件Agent] 回复已通过发送服务发出：${preview}...`);
      return { sendStatus: 'sent' };
    } catch (error) {
      console.error('[邮件Agent] 邮件发送失败：', error);
      return {
        sendStatus: 'failed',
        sendError: error instanceof Error ? error.message : String(error),
      };
    }
  }

  // 未配置发送服务时打印日志，便于本地演示
  console.log(`[邮件Agent] 模拟发送回复给 ${state.senderEmail}：${preview}...`);
  return { sendStatus: 'sent' };
}

export const emailAgent = new StateGraph(EmailStateDefinition)
  .addNode('read_email', readEmail)
  .addNode('classify_email', classifyEmail, {
    ends: ['search_docs', 'bug_tracking'], // 分类邮件后，根据意图选择下一步节点
  })
  .addNode('search_docs', searchDocs, {
    retryPolicy: { maxAttempts: 3, initialInterval: 1000 }, // 重试策略
    ends: ['write_response'],
  })
  .addNode('bug_tracking', bugTracking, {
    ends: ['write_response'],
  })
  .addNode('write_response', writeResponse, {
    ends: ['human_review', 'send_reply'],
  })
  .addNode('human_review', humanReview, {
    ends: ['send_reply', END],
  })
  .addNode('send_reply', sendReply)
  .addEdge(START, 'read_email')
  .addEdge('read_email', 'classify_email')
  .addEdge('send_reply', END)
  .compile({
    checkpointer: memory,
  });
