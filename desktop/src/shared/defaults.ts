import { defaultModels } from './models';
import type { Column, QueueRules, Settings, ToneSliders, Voice, VoiceLanguage } from './types';

export const DEFAULT_RULES: QueueRules = {
  topics: [],
  prefer: { questionsToYou: true, mentions: true, mutuals: true, fresh: false },
  skip: { giveaways: true, bigThreads: true },
  languages: 'both',
  freshness: '24h',
};

export const DEFAULT_COLUMNS: Column[] = [
  { id: 'for-you', kind: 'for-you', title: 'For You', paused: false },
  { id: 'mentions', kind: 'mentions', title: 'Mentions', paused: false },
];

export function defaultSettings(): Settings {
  return {
    onboarded: false,
    general: { startWithWindows: false, openOn: 'desk', appLanguage: 'en', density: 'comfortable', reduceMotion: false },
    ai: { provider: 'claude', ...withModels('claude'), antiSlop: 'strict' },
    queue: structuredClone(DEFAULT_RULES),
    columns: structuredClone(DEFAULT_COLUMNS),
    privacy: { keepHistory: true, diagnostics: false },
    usage: { month: new Date().toISOString().slice(0, 7), requests: 0 },
  };
}

function withModels(provider: Settings['ai']['provider']) {
  const m = defaultModels(provider);
  return { writingModel: m.writing, readingModel: m.reading };
}

export interface VoiceTemplate {
  key: 'builder' | 'friendly' | 'formal';
  /** Name shown on the template card. */
  label: string;
  /** One-line sample reply on the card. */
  sample: string;
  voice: {
    name: string;
    description: string;
    language: VoiceLanguage;
    tone: ToneSliders;
    leanOn: string[];
    neverSay: string[];
    examples: string[];
  };
}

export const VOICE_TEMPLATES: VoiceTemplate[] = [
  {
    key: 'builder',
    label: 'Builder',
    sample: 'What worked for us: read the thread first.',
    voice: {
      name: 'Builder voice',
      description: 'Indie builder. Writes short, dry, specific replies. Shares what worked, not what to buy.',
      language: 'match',
      tone: { formality: 30, humor: 45, technical: 60, empathy: 55, energy: 40, authenticity: 85 },
      leanOn: ['what worked for us', 'small thing:'],
      neverSay: ['Great point!', 'game-changer', "Let's dive in", 'emoji'],
      examples: [],
    },
  },
  {
    key: 'friendly',
    label: 'Friendly expert',
    sample: 'Setuju banget. Tip kecil: baca full thread dulu.',
    voice: {
      name: 'Friendly expert',
      description: 'Warm and practical. Agrees where it is true, then adds one tip people can use today.',
      language: 'match',
      tone: { formality: 35, humor: 30, technical: 50, empathy: 80, energy: 55, authenticity: 75 },
      leanOn: ['tip kecil:', 'one thing that helped:'],
      neverSay: ['Great question!', 'Absolutely!'],
      examples: [],
    },
  },
  {
    key: 'formal',
    label: 'Formal office',
    sample: 'Terima kasih atas wawasannya, sangat relevan.',
    voice: {
      name: 'Kantor formal',
      description: 'Polite and complete. Full sentences, no slang, no emoji. Fits work accounts.',
      language: 'id',
      tone: { formality: 85, humor: 5, technical: 45, empathy: 60, energy: 30, authenticity: 60 },
      leanOn: [],
      neverSay: ['emoji', 'gue', 'lo'],
      examples: [],
    },
  },
];

export function voiceFromTemplate(key: VoiceTemplate['key'], id: string, now = new Date().toISOString()): Voice {
  const t = VOICE_TEMPLATES.find((v) => v.key === key) ?? VOICE_TEMPLATES[0];
  return { id, ...structuredClone(t.voice), isDefault: false, uses: 0, createdAt: now, updatedAt: now };
}

export const TONE_LABELS: Record<keyof ToneSliders, string> = {
  formality: 'Formality',
  humor: 'Humor',
  technical: 'Technical',
  empathy: 'Empathy',
  energy: 'Energy',
  authenticity: 'Authenticity',
};

export const LANGUAGE_LABELS: Record<VoiceLanguage, string> = {
  match: 'Match the post',
  en: 'English',
  id: 'Indonesian',
  mixed: 'Mixed',
};
