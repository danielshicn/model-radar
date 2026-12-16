import { inputSchemas, outputSchemas } from './contracts.js';
import type { InputSchema, Mode, Output, OutputSchema, Quote, Version } from './contracts.js';
import { recognize } from './standard-models.js';
import type { Site, Source } from './snapshots.js';
import { tierKey } from './quote-identity.js';

type ObjectData = Record<string, unknown>;
const tokenFields = {
  inputPricePerMillion: 'input', outputPricePerMillion: 'output', cacheReadPricePerMillion: 'cache-read',
  cacheWritePricePerMillion: 'cache-write', cacheWriteHourPricePerMillion: 'cache-write-hour',
  audioPricePerMillion: 'audio-input',
};

function object(value: unknown): value is ObjectData {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decimal(value: unknown) {
  if (value == null) return null;
  const text = String(value);
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(text)) {
    throw new Error('invalid_decimal');
  }
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}

function conditions(data: ObjectData, keys: string[]) {
  return Object.fromEntries(keys.filter((key) => data[key] != null).map((key) => [key, data[key]]));
}

function convertBilling(code: string, row: ObjectData, pointer: string, output: Output, schema: OutputSchema, current: boolean) {
  const rule = row.billingRule;
  const before = output.quotes.length;
  function issue(path: string, reason: string) {
    output.issues.push({ pointer: path, reason });
    output.protectedCodes.push(code);
  }

  function add(data: ObjectData, path: string, mode: Mode, key: string, metric: string,
    unit: string, price: unknown, dimensions: ObjectData) {
    try {
      const amount = decimal(price);
      const quote = {
        code, key, pointer: path, mode, metric, unit, scope: 'public', basis: 'site-published',
        pricingCurrency: data.pricingCurrency ?? (object(rule) ? rule.pricingCurrency : null) ?? null,
        settlementCurrency: data.settlementCurrency ?? (object(rule) ? rule.settlementCurrency : null) ?? null,
        amount, priceStatus: amount === null ? 'unknown' : 'known', conditions: { ...conditions(row, ['groupName']), ...dimensions },
      };
      if (!schema.quote(quote)) throw new Error('invalid_quote_fields');
      if ((!current || amount !== null) && !['multiplier', 'unknown'].includes(unit) && (!quote.pricingCurrency || !quote.settlementCurrency)) {
        throw new Error('missing_currency');
      }
      output.quotes.push(quote);
    } catch (error) { issue(path, (error as Error).message); }
  }

  if (!object(rule)) {
    add({}, `${pointer}/billingRule`, 'unpublished', 'unpublished', 'unspecified', 'unknown', null, {});
    return;
  }

  const root = `${pointer}/billingRule`;
  if (rule.displayMode != null && !['VIDEO_SCENARIOS', 'IMAGE_SURCHARGE'].includes(String(rule.displayMode))) {
    issue(root, 'pricing_mode_undefined');
    return;
  }
  const exchange = conditions(rule, ['exchangeRate']);

  function each(data: ObjectData, field: string, path: string, visit: (item: ObjectData, index: number, itemPath: string) => void) {
    const items = data[field];
    if (items == null) return;
    if (!Array.isArray(items)) {
      issue(`${path}/${field}`, 'invalid_rule_list');
      return;
    }
    items.forEach((item: unknown, index) => {
      const itemPath = `${path}/${field}/${index}`;
      if (object(item)) visit(item, index, itemPath);
      else issue(itemPath, 'invalid_rule_item');
    });
  }

  function tokens(data: ObjectData, path: string, mode: Mode, prefix: string, dimensions: ObjectData) {
    for (const [field, metric] of Object.entries(tokenFields)) {
      if (data[field] != null || (current && Object.hasOwn(data, field))) {
        const key = current && mode === 'token-tier' ? tierKey(dimensions, metric) : `${prefix}/${metric}`;
        add(data, `${path}/${field}`, mode, key, metric, 'million-tokens', data[field], dimensions);
      }
    }
  }

  function surcharges(data: ObjectData, path: string, prefix: string, dimensions: ObjectData) {
    each(data, 'surcharges', path, (item, index, itemPath) => {
      const metric = item.metricKey;
      if (typeof metric !== 'string' || !metric || (item.unitPrice == null && item.multiplier == null)) {
        issue(itemPath, 'pricing_mode_unsupported');
        return;
      }
      const key = `${prefix}/surcharge/${JSON.stringify([metric, item.code ?? index])}`;
      const context = { ...dimensions, ...conditions(item, ['unitSize']) };
      if (item.unitPrice != null) add(data, `${itemPath}/unitPrice`, 'usage-surcharge', `${key}/price`, metric, 'metered-unit', item.unitPrice, context);
      if (item.multiplier != null) add(data, `${itemPath}/multiplier`, 'usage-surcharge', `${key}/multiplier`, metric, 'multiplier', item.multiplier, context);
    });
  }

  tokens(rule, root, 'token', 'base', exchange);
  each(rule, 'tiers', root, (tier, index, path) => {
    const start = output.quotes.length;
    tokens(tier, path, 'token-tier', `tier/${index}`, { ...exchange, ...conditions(tier, ['inputThresholdK', 'outputThresholdK', 'description']) });
    if (output.quotes.length === start) issue(path, 'pricing_mode_unsupported');
  });
  each(rule, 'scenarioRules', root, (scenario, index, path) => {
    const start = output.quotes.length;
    const key = `scenario/${JSON.stringify(scenario.sceneCode ?? index)}`;
    const dimensions = { ...exchange, ...conditions(scenario, ['inputMode', 'resolution']) };
    tokens(scenario, path, 'video-scenario', key, dimensions);
    for (const [field, metric] of [['pricePerSecond', 'output'], ['inputPricePerSecond', 'input']]) {
      if (scenario[field] != null || (current && Object.hasOwn(scenario, field))) {
        add(scenario, `${path}/${field}`, 'video-scenario', `${key}/${metric}-seconds`, metric, 'second', scenario[field], dimensions);
      }
    }
    surcharges(scenario, path, key, dimensions);
    if (output.quotes.length === start) issue(path, 'pricing_mode_unsupported');
  });
  surcharges(rule, root, 'base', exchange);
  each(rule, 'timeBands', root, (band, index, path) => {
    add(rule, `${path}/priceMultiplier`, 'time-band', `time-band/${JSON.stringify(band.code ?? index)}`,
      'price-multiplier', 'multiplier', band.priceMultiplier, { ...conditions(band, ['windows', 'defaultBand']), ...conditions(rule, ['timeZone']) });
  });
  for (const [data, field, path] of [[rule, 'minPrice', root], [row, 'minCharge', pointer]] as const) {
    if (data[field] != null || (current && Object.hasOwn(data, field))) {
      add(data, `${path}/${field}`, 'minimum-charge', `minimum/${field}`, 'minimum', 'charge', data[field], exchange);
    }
  }
  if (output.quotes.length === before) issue(root, 'pricing_mode_unsupported');
}

function convert(site: Site, source: Source, body: unknown, input: InputSchema, schema: OutputSchema, current: boolean): Output {
  if (!input.envelope(body)) throw new Error('input_schema_mismatch');
  const output: Output = { models: [], quotes: [], issues: [], protectedCodes: [], unknownCoverage: false };
  const codeCounts = new Map<string, number>();
  for (const row of body.data) {
    if (object(row) && typeof row.innerCode === 'string' && row.innerCode) {
      codeCounts.set(row.innerCode, (codeCounts.get(row.innerCode) ?? 0) + 1);
    }
  }
  body.data.forEach((row, index) => {
    const pointer = `/data/${index}`;
    const code = object(row) && typeof row.innerCode === 'string' ? row.innerCode : '';
    const duplicate = (codeCounts.get(code) ?? 0) > 1;
    function invalid(reason: string) {
      output.issues.push({ pointer, reason });
      if (code) output.protectedCodes.push(code);
      else output.unknownCoverage = true;
    }
    if (duplicate) return invalid('duplicate_model_code');
    if (source === 'catalog' && input.catalogRow(row)) {
      const standardId = recognize(site, row.innerCode);
      output.models.push({ code: row.innerCode, name: row.name, group: row.groupName ?? null, modality: row.modelType ?? null,
        standardId, identification: standardId ? 'recognized' : 'unrecognized' });
      convertBilling(row.innerCode, row, pointer, output, schema, current);
    } else if (source === 'discount' && input.discountRow(row)) {
      try {
        const amount = row.configured ? decimal(row.discount) : null;
        output.quotes.push({ code: row.innerCode, key: 'agent/multiplier', pointer: `${pointer}/discount`, mode: 'agent-discount',
          metric: 'price-multiplier', unit: 'multiplier', scope: 'authorized-agent', basis: 'discount-rule', pricingCurrency: null,
          settlementCurrency: null, amount, priceStatus: row.configured ? 'known' : 'not-applicable', conditions: {} });
      } catch { invalid('invalid_discount'); }
    } else invalid('input_row_schema_mismatch');
  });

  const seen = new Set<string>();
  const collisions = new Set<string>();
  const identity = (quote: Quote) => JSON.stringify([quote.code, quote.key]);
  for (const quote of output.quotes) {
    const key = identity(quote);
    if (seen.has(key)) {
      collisions.add(key);
      output.issues.push({ pointer: quote.pointer, reason: 'duplicate_quote_key' });
      output.protectedCodes.push(quote.code);
    }
    seen.add(key);
  }
  output.quotes = output.quotes.filter((quote) => !collisions.has(identity(quote)));
  if (!schema.output(output)) throw new Error('output_schema_mismatch');
  return output;
}

export function transform(site: Site, source: Source, body: unknown, version: Version): Output {
  return convert(site, source, body, inputSchemas[version.input], outputSchemas[version.output],
    version.transform === 'huanchangai-2' || version.transform === 'yseeai-2');
}
