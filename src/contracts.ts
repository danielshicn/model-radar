import { Ajv } from 'ajv';
import type { Site } from './snapshots.js';

const ajv = new Ajv({ strict: true, allErrors: true });
const text = { type: 'string', minLength: 1 };
const object = { type: 'object' };
const nullableText = { anyOf: [text, { type: 'null' }] };
const decimalPattern = '^(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?$';
const rawDecimal = { anyOf: [{ type: 'string', pattern: decimalPattern }, { type: 'number', minimum: 0 }] };

export const envelope = ajv.compile<{ code: number; data: unknown[] }>({
  type: 'object', required: ['code', 'data'], properties: { code: { const: 200 }, data: { type: 'array' } },
});

type RawCatalogRow = {
  innerCode: string; name: string; groupName?: string | null; modelType?: string | null;
  billingTemplate?: string | null; billingRule?: Record<string, unknown> | null;
};
export const catalogRow = ajv.compile<RawCatalogRow>({
  type: 'object', required: ['innerCode', 'name'],
  properties: { innerCode: text, name: text, groupName: nullableText, modelType: nullableText,
    billingTemplate: nullableText, billingRule: { anyOf: [object, { type: 'null' }] } },
});

export type RawDiscountRow = { innerCode: string; configured: boolean; discount?: string | number | null };
export const discountRow = ajv.compile<RawDiscountRow>({
  type: 'object', required: ['innerCode', 'configured'],
  properties: { innerCode: text, configured: { type: 'boolean' }, discount: { anyOf: [rawDecimal, { type: 'null' }] } },
  if: { properties: { configured: { const: true } } },
  then: { required: ['discount'], properties: { discount: rawDecimal } },
});

export const modes = ['token', 'token-tier', 'video-scenario', 'usage-surcharge', 'time-band', 'minimum-charge', 'agent-discount', 'unpublished'] as const;
export type Mode = typeof modes[number];
export type Model = { code: string; name: string; group: string | null; modality: string | null;
  standardId: string | null; identification: 'recognized' | 'unrecognized' };
export type Quote = {
  code: string; key: string; pointer: string; mode: Mode; metric: string; unit: string;
  scope: 'public' | 'authorized-agent'; basis: 'site-published' | 'discount-rule';
  pricingCurrency: string | null; settlementCurrency: string | null; amount: string | null;
  priceStatus: 'known' | 'unknown' | 'not-applicable'; conditions: Record<string, unknown>;
};
export type Issue = { pointer: string; reason: string };
export type Output = { models: Model[]; quotes: Quote[]; issues: Issue[]; protectedCodes: string[]; unknownCoverage: boolean };

const model = {
  type: 'object', additionalProperties: false,
  required: ['code', 'name', 'group', 'modality', 'standardId', 'identification'],
  properties: { code: text, name: text, group: nullableText, modality: nullableText, standardId: nullableText,
    identification: { enum: ['recognized', 'unrecognized'] } },
  if: { properties: { identification: { const: 'recognized' } } },
  then: { properties: { standardId: text } },
  else: { properties: { standardId: { type: 'null' } } },
};
const quote = {
  type: 'object', additionalProperties: false,
  required: ['code', 'key', 'pointer', 'mode', 'metric', 'unit', 'scope', 'basis', 'pricingCurrency',
    'settlementCurrency', 'amount', 'priceStatus', 'conditions'],
  properties: {
    code: text, key: text, pointer: { type: 'string', pattern: '^/data/[0-9]+(?:/|$)' }, mode: { enum: modes },
    metric: text, unit: text, scope: { enum: ['public', 'authorized-agent'] }, basis: { enum: ['site-published', 'discount-rule'] },
    pricingCurrency: nullableText, settlementCurrency: nullableText, amount: nullableText,
    priceStatus: { enum: ['known', 'unknown', 'not-applicable'] }, conditions: object,
  },
  if: { properties: { priceStatus: { const: 'known' } } },
  then: { properties: { amount: { type: 'string', pattern: decimalPattern } } },
  else: { properties: { amount: { type: 'null' } } },
};
export const validQuote = ajv.compile<Quote>(quote);
export const validOutput = ajv.compile<Output>({
  type: 'object', additionalProperties: false,
  required: ['models', 'quotes', 'issues', 'protectedCodes', 'unknownCoverage'],
  properties: {
    models: { type: 'array', items: model }, quotes: { type: 'array', items: quote },
    issues: { type: 'array', items: { type: 'object', required: ['pointer', 'reason'], properties: { pointer: text, reason: text } } },
    protectedCodes: { type: 'array', items: text }, unknownCoverage: { type: 'boolean' },
  },
});

const v1Input = { envelope, catalogRow, discountRow };
export const inputSchemas = { 'huanchangai-1': v1Input, 'yseeai-1': v1Input };
export const outputSchemas = { 'unified-1': { quote: validQuote, output: validOutput } };
export type InputSchema = typeof v1Input;
export type OutputSchema = typeof outputSchemas['unified-1'];

const compatibility = {
  huanchangai: [
    { input: 'huanchangai-1', transform: 'huanchangai-1', output: 'unified-1', registry: '1' },
    { input: 'huanchangai-1', transform: 'huanchangai-2', output: 'unified-1', registry: '1' },
  ],
  yseeai: [
    { input: 'yseeai-1', transform: 'yseeai-1', output: 'unified-1', registry: '1' },
    { input: 'yseeai-1', transform: 'yseeai-2', output: 'unified-1', registry: '1' },
  ],
} as const satisfies Record<Site, readonly Record<string, string>[]>;
export type Version = typeof compatibility[Site][number];
export type VersionSelection = { input: string; transform: string; output: string };

const dailyVersions = {
  huanchangai: { input: 'huanchangai-1', transform: 'huanchangai-2' },
  yseeai: { input: 'yseeai-1', transform: 'yseeai-2' },
} as const satisfies Record<Site, Pick<VersionSelection, 'input' | 'transform'>>;

export function dailyVersion(site: Site, env: NodeJS.ProcessEnv): Version {
  const prefix = `RADAR_${site.toUpperCase()}`;
  return resolveVersion(site, {
    input: env[`${prefix}_INPUT_SCHEMA`] ?? dailyVersions[site].input,
    transform: env[`${prefix}_TRANSFORM`] ?? dailyVersions[site].transform,
    output: env.RADAR_OUTPUT_SCHEMA ?? 'unified-1',
  });
}

export function resolveVersion(site: Site, selected: VersionSelection): Version {
  const supported = compatibility[site];
  const version = supported.find((entry) => selected.input === entry.input && selected.transform === entry.transform && selected.output === entry.output);
  if (!version) throw new Error('unsupported_version_combination');
  return version;
}
