import type { Mode } from './contracts.js';
import type { Site } from './snapshots.js';

// This catalog and the alias mappings are pinned by the transform versions in contracts.ts.
export const standardModels = {
  'openai/gpt-image-2': { vendor: 'OpenAI', name: 'GPT Image 2', version: '2', modes: ['token', 'usage-surcharge'] },
  'bytedance/seedance-2.0': { vendor: 'ByteDance', name: 'Seedance', version: '2.0', modes: ['video-scenario'] },
  'bytedance/seedance-2.5': { vendor: 'ByteDance', name: 'Seedance', version: '2.5', modes: ['video-scenario'] },
  'deepseek/deepseek-v4.1-flash': { vendor: 'DeepSeek', name: 'DeepSeek Flash', version: '4.1', modes: ['token', 'time-band'] },
} satisfies Record<string, { vendor: string; name: string; version: string; modes: Mode[] }>;

type StandardId = keyof typeof standardModels;
const siteAliases: Record<Site, ReadonlyMap<string, StandardId>> = {
  huanchangai: new Map([
    ['gpt-image-2', 'openai/gpt-image-2'],
    ['doubao-seedance-2.0', 'bytedance/seedance-2.0'],
    ['deepseek-v4.1-flash', 'deepseek/deepseek-v4.1-flash'],
  ]),
  yseeai: new Map([
    ['gpt-image-2', 'openai/gpt-image-2'],
    ['dreamina-seedance-2.0', 'bytedance/seedance-2.0'],
    ['dreamina-seedance-2.5', 'bytedance/seedance-2.5'],
  ]),
};

export function recognize(site: Site, code: string) {
  return siteAliases[site].get(code) ?? null;
}
