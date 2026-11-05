import Anthropic from '@anthropic-ai/sdk';
import type {
  Base64ImageSource,
  ContentBlock,
  ContentBlockParam,
  MessageCreateParamsNonStreaming,
  MessageParam,
} from '@anthropic-ai/sdk/resources/messages';

import { errMessage, recordTaskEvent } from '../systemEvents';

// Ghi kết quả mỗi lần gọi Claude vào sổ sự kiện (đèn "Claude AI" trên trang Sơ đồ hệ thống).
// Lỗi do dữ liệu đầu vào (4xx khác 401/403/429) chỉ tính là "cần chú ý", không phải lỗi dịch vụ.
async function tracked<T>(fn: () => Promise<T>): Promise<T> {
  try {
    const r = await fn();
    recordTaskEvent('svc-claude', 'ok');
    return r;
  } catch (e) {
    const status = (e as { status?: number } | null)?.status;
    const serious = status === undefined || status === 401 || status === 403 || status === 429 || status >= 500;
    recordTaskEvent('svc-claude', serious ? 'error' : 'warn', errMessage(e), { status });
    throw e;
  }
}

// Singleton — tái sử dụng connection, không tạo mới mỗi request
let _client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!_client) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY chưa được cấu hình trong .env.local');
    _client = new Anthropic({ apiKey });
  }
  return _client;
}

export interface ClaudeCallParams {
  model?: 'claude-haiku-4-5' | 'claude-sonnet-4-6';
  system: string;
  userMessage: string;
  temperature?: number;
  maxTokens?: number;
}

export async function callClaude(params: ClaudeCallParams): Promise<string> {
  const client = getClient();

  const response = await tracked(() => client.messages.create({
    model: params.model ?? 'claude-haiku-4-5',
    max_tokens: params.maxTokens ?? 2048,
    temperature: params.temperature ?? 0.3,
    system: params.system,
    messages: [{ role: 'user', content: params.userMessage }],
  }));

  const u = response.usage;
  console.error(`[Claude] in=${u.input_tokens} out=${u.output_tokens}`);

  const content = response.content[0];
  if (content.type !== 'text') throw new Error('Unexpected response type from Claude');
  return content.text;
}

export interface ClaudeChatParams {
  model?: 'claude-haiku-4-5' | 'claude-sonnet-4-6';
  system: string;
  messages: MessageParam[];
  tools?: unknown[];
  temperature?: number;
  maxTokens?: number;
}

export async function callClaudeChat(params: ClaudeChatParams): Promise<ContentBlock[]> {
  const client = getClient();

  // Wrap system in array with cache_control — cached across tool-use loop iterations
  const systemBlock = [{ type: 'text' as const, text: params.system, cache_control: { type: 'ephemeral' as const } }];

  const createParams: MessageCreateParamsNonStreaming = {
    model: params.model ?? 'claude-sonnet-4-6',
    max_tokens: params.maxTokens ?? 4096,
    temperature: params.temperature ?? 0.1,
    system: systemBlock,
    messages: params.messages,
  };

  if (params.tools && params.tools.length > 0) {
    // Mark last tool with cache_control so entire tools array is cached
    const tools = params.tools.map((tool, i) =>
      i === params.tools!.length - 1
        ? { ...(tool as Record<string, unknown>), cache_control: { type: 'ephemeral' as const } }
        : tool
    );
    createParams.tools = tools as MessageCreateParamsNonStreaming['tools'];
  }

  const response = await tracked(() => client.messages.create(createParams));

  const u = response.usage;
  console.error(`[Claude/chat] in=${u.input_tokens} out=${u.output_tokens} cache_read=${u.cache_read_input_tokens ?? 0} cache_write=${u.cache_creation_input_tokens ?? 0}`);

  return response.content;
}

export interface ClaudeFileCallParams {
  model?: 'claude-haiku-4-5' | 'claude-sonnet-4-6';
  system: string;
  textPrompt: string;
  file: { base64: string; mimeType: string };
  maxTokens?: number;
}

export async function callClaudeWithFile(params: ClaudeFileCallParams): Promise<string> {
  const client = getClient();
  const { base64, mimeType } = params.file;

  const isImage = mimeType.startsWith('image/');
  const isPDF = mimeType === 'application/pdf';

  if (!isImage && !isPDF) {
    throw new Error(`Định dạng không hỗ trợ: ${mimeType}. Chỉ hỗ trợ PDF và ảnh (JPG, PNG).`);
  }

  const baseParams = {
    model: (params.model ?? 'claude-haiku-4-5') as string,
    max_tokens: params.maxTokens ?? 2048,
    system: params.system,
  };

  if (isImage) {
    const response = await tracked(() => client.messages.create({
      ...baseParams,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mimeType as Base64ImageSource['media_type'], data: base64 } },
          { type: 'text', text: params.textPrompt },
        ],
      }],
    }));
    const u = response.usage;
    console.error(`[Claude/file] in=${u.input_tokens} out=${u.output_tokens}`);
    const block = response.content[0];
    if (block.type !== 'text') throw new Error('Unexpected response type from Claude');
    return block.text;
  } else {
    // PDF requires beta
    const response = await tracked(() => client.beta.messages.create({
      ...baseParams,
      messages: [{
        role: 'user',
        content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } },
          { type: 'text', text: params.textPrompt },
        ] satisfies ContentBlockParam[],
      }],
      betas: ['pdfs-2024-09-25'],
    }));
    const u = response.usage;
    console.error(`[Claude/file] in=${u.input_tokens} out=${u.output_tokens}`);
    const block = response.content[0];
    if (block.type !== 'text') throw new Error('Unexpected response type from Claude');
    return block.text;
  }
}
