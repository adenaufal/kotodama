import type { Provider } from './types';

// Claude ids are bare (no date suffix). Claude 5-family models reject
// temperature/top_p/top_k, so the client never sends sampling params to Claude.

export interface ModelOption {
  id: string;
  label: string;
  note?: string;
}

export interface ProviderInfo {
  id: Provider;
  name: string;
  /** Short name used in sentences: "Writing with Claude Sonnet 5.5". */
  short: string;
  keyHint: string;
  keyPrefix?: string;
  writing: ModelOption[];
  /** Vision-capable and cheap: used to read posts and images. */
  reading: ModelOption[];
}

export const PROVIDERS: Record<Provider, ProviderInfo> = {
  claude: {
    id: 'claude',
    name: 'Anthropic Claude',
    short: 'Claude',
    keyHint: 'sk-ant-…',
    keyPrefix: 'sk-ant-',
    writing: [
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Default' },
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Best writing, slower' },
      { id: 'claude-fable-5-1', label: 'Claude Fable 5.1' },
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Fastest' },
      { id: 'claude-sonnet-5', label: 'Claude Sonnet 5' },
    ],
    reading: [
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Default' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    short: 'OpenAI',
    keyHint: 'sk-…',
    keyPrefix: 'sk-',
    writing: [
      { id: 'gpt-5.2', label: 'GPT-5.2', note: 'Default' },
      { id: 'gpt-5.1', label: 'GPT-5.1' },
      { id: 'gpt-5-mini', label: 'GPT-5 mini', note: 'Fastest' },
      { id: 'gpt-4.1', label: 'GPT-4.1' },
    ],
    reading: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini', note: 'Default' },
      { id: 'gpt-5-mini', label: 'GPT-5 mini' },
    ],
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    short: 'Gemini',
    keyHint: 'AIza…',
    keyPrefix: 'AIza',
    writing: [
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', note: 'Default' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', note: 'Fastest' },
    ],
    reading: [
      { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite', note: 'Default' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    ],
  },
};

export function defaultModels(provider: Provider): { writing: string; reading: string } {
  return { writing: PROVIDERS[provider].writing[0].id, reading: PROVIDERS[provider].reading[0].id };
}

export function modelLabel(provider: Provider, id: string): string {
  const all = [...PROVIDERS[provider].writing, ...PROVIDERS[provider].reading];
  return all.find((m) => m.id === id)?.label ?? id;
}
