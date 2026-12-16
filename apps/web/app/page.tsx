import Link from 'next/link';
import { notFound } from 'next/navigation';
import { auditLog, isSite, modelDetail, modelIndex, siteNames, withReadStore } from 'model-radar/read-store';
import { offset } from './query';

export const dynamic = 'force-dynamic';
const discountLabels = { 'login-required': '等待续登', unknown: '未知', expired: '已过期', available: '可用' };
const sourceNames: Record<string, string> = { catalog: '公开目录', discount: '代理折扣' };
const labels: Record<string, string> = { complete: '完整', partial: '部分', failed: '失败', committed: '已入库', duplicate: '重复跳过',
  skipped: '跳过', preview: '预览', ingest: '入库', replay: '重放', observation: '站点观测', correction: '系统修正',
  added: '新增', changed: '变更', removed: '移除', restored: '恢复', model: '模型', quote: '报价' };
const display = (label: string) => labels[label] ?? label;
const modelHref = (site: string, code: string) => `/?${new URLSearchParams({ site, code })}`;
const time = (value: string | null) => value ? `${value.slice(0, 16).replace('T', ' ')} UTC` : '—';

function Table({ headers, children }: { headers: string[]; children: React.ReactNode }) {
  return <div className="surface scroll"><table><thead><tr>{headers.map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
    <tbody>{children}</tbody></table></div>;
}

function Pager({ start, step, more, filter }: { start: number; step: number; more: boolean; filter: Record<string, string> }) {
  const href = (page: number) => `/?${new URLSearchParams({ ...filter, offset: String(page) })}`;
  return <div className="pager">{start > 0 && <Link href={href(Math.max(0, start - step))}>上一页</Link>}
    {more && <Link href={href(start + step)}>下一页</Link>}</div>;
}

type Entry = NonNullable<ReturnType<typeof modelDetail>>['current'][number];
function amount(quote: Entry['quote']) {
  if (quote.priceStatus === 'not-applicable') return '未配置';
  if (quote.amount === null) return '未知';
  return `${quote.amount}${quote.pricingCurrency ? ` ${quote.pricingCurrency}` : ' ×'}`;
}
function Quotes({ rows, history = false }: { rows: Entry[]; history?: boolean }) {
  if (!rows.length) return <p className="empty surface muted">暂无记录</p>;
  return <Table headers={['来源', '计费项', '金额与单位', '档位与条件', '观测时间', '证据']}>
    {rows.map(({ quote, source, observed_at, batch_id, pointer, active }, index) => <tr key={`${batch_id}/${quote.key}/${index}`}>
      <td>{sourceNames[source]}{history && !active && <><br/><small>已移除</small></>}</td>
      <td><span className="break">{quote.metric}</span><br/><small>{quote.mode}</small></td>
      <td className="num">{amount(quote)}<br/><small>{quote.unit}{quote.settlementCurrency && ` · 结算 ${quote.settlementCurrency}`}</small></td>
      <td className="break">{Object.entries(quote.conditions).map(([key, value]) => <div key={key}><small>{key}</small> {typeof value === 'object' ? JSON.stringify(value) : String(value)}</div>)}</td>
      <td className="num">{time(observed_at)}</td><td><a href={`/api/evidence?${new URLSearchParams({ batch: batch_id, source, pointer })}`}>查看原始证据</a></td>
    </tr>)}
  </Table>;
}

function Detail({ detail, start }: { detail: NonNullable<ReturnType<typeof modelDetail>>; start: number }) {
  return <><p><Link href="/">返回模型目录</Link></p><h1>{detail.model.name}</h1>
    <div className="summary"><span>{siteNames[detail.site]} · {detail.code}</span><span>{detail.model.standardId ?? '标准模型未识别'}</span>
      <span>{detail.active ? detail.missingSince ? '待确认缺失' : '在线' : '已下线'}</span>
      <span className="muted">最近确认 {time(detail.confirmedAt)}</span></div>
    <div className="summary"><span>代理折扣 {discountLabels[detail.discount]}</span><span>厂商官方报价 未知</span></div>
    <h2>{detail.siteActive ? '当前报价与折扣' : '最近报价与折扣（站点未确认在线）'}</h2><Quotes rows={detail.current}/>
    <h2>同口径公开价</h2>{detail.comparison.length ? <Table headers={['计费项与条件', '本站', '对照站']}>
      {detail.comparison.map(({ local, other, conditions }) => <tr key={`${other.site}/${other.quote.code}/${other.quote.key}`}>
        <td>{local.metric} · {local.unit}<br/><small>{JSON.stringify(conditions)}</small></td>
        <td>{amount(local)}<br/><small>结算 {local.settlementCurrency}</small></td>
        <td><Link href={modelHref(other.site, other.quote.code)}>{siteNames[other.site]} · {amount(other.quote)}</Link><br/>
          <small>结算 {other.quote.settlementCurrency}</small></td></tr>)}
    </Table> : <p className="empty surface muted">暂无可对齐的公开价</p>}
    <h2>报价历史</h2><Quotes rows={detail.history} history/><Pager start={start} step={100} more={detail.historyMore} filter={{ site: detail.site, code: detail.code }}/>
  </>;
}

function Audit({ start }: { start: number }) {
  const data = withReadStore((db) => auditLog(db, start)) ?? { runs: [], events: [], more: false };
  return <><h1>运行与事件</h1><h2>入库运行</h2>{data.runs.length ? <Table headers={['批次与站点', '版本', '时间', '来源结果']}>
    {data.runs.map((run) => <tr key={run.id}><td>#{run.id} · {siteNames[run.site]} · {display(run.mode)}<br/><small>{run.batch_id}</small></td>
      <td>{run.input_version}<br/>{run.transform_version}<br/>{run.output_version} · 目录 {run.registry_version}</td>
      <td>{time(run.started_at)}<br/><small>{run.finished_at ? `结束 ${time(run.finished_at)}` : '运行未结束'}</small></td>
      <td>{run.sources.map((source) => <div key={source.source}>{sourceNames[source.source]} · {display(source.outcome)}
        {source.coverage && ` · ${display(source.coverage)}`}{source.import_id && ` · 入库 #${source.import_id}`}
        {source.reason && <small> {source.reason} · 最近成功 {time(source.last_success_at)}</small>}
        {source.issues !== '[]' && <details><summary>转换问题</summary><pre className="break">{source.issues}</pre></details>}</div>)}</td></tr>)}
  </Table> : <p className="empty surface muted">暂无入库运行</p>}
  <h2>变更事件</h2>{data.events.length ? <Table headers={['模型', '变更', '来源', '入库时间']}>
    {data.events.map((entry) => <tr key={entry.id}><td><Link href={modelHref(entry.site, entry.model_code)}>{entry.model_code}</Link></td>
      <td>{display(entry.entity)} · {display(entry.change)} · {display(entry.origin)}</td><td>{siteNames[entry.site]} · {sourceNames[entry.source]}</td><td>{time(entry.started_at)}</td></tr>)}
  </Table> : <p className="empty surface muted">暂无变更</p>}<Pager start={start} step={30} more={data.more} filter={{ view: 'audit' }}/></>;
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const site = isSite(params.site) ? params.site : undefined;
  const term = typeof params.q === 'string' ? params.q : '';
  const start = offset(typeof params.offset === 'string' ? params.offset : undefined);
  if (params.view === 'audit') return <Audit start={start}/>;
  if (site && typeof params.code === 'string') {
    const code = params.code;
    const detail = withReadStore((db) => modelDetail(db, site, code, start));
    if (!detail) notFound();
    return <Detail detail={detail} start={start}/>;
  }
  const data = withReadStore((db) => modelIndex(db, { site, q: term, offset: start })) ?? { models: [], states: [], more: false };
  return <><h1>模型目录</h1><dl className="sites">{data.states.map((entry) => <div className="site" key={entry.site}>
    <dt>{siteNames[entry.site]}</dt><dd>站点 {entry.siteStatus ? entry.siteStatus.active ? '在线' : '失效' : '待采集'}</dd>
    <dd>代理折扣 {discountLabels[entry.discount]}</dd>
    {entry.sources.map((source) => <dd className="muted" key={source.source}>{sourceNames[source.source]} · {display(source.status)} · 最近成功 {time(source.last_success_at)}</dd>)}</div>)}</dl>
    <form action="/"><input aria-label="搜索模型" name="q" defaultValue={term} maxLength={120} placeholder="模型名或编码"/>
      <select aria-label="站点" name="site" defaultValue={site ?? ''}><option value="">全部站点</option>
        {Object.entries(siteNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select><button>搜索</button></form>
    {data.models.length ? <Table headers={['模型', '站点', '标准模型', '状态']}>
      {data.models.map(({ site, model, active, missing_since }) => <tr key={`${site}/${model.code}`}>
        <td><Link href={modelHref(site, model.code)}>{model.name}</Link><br/><small>{model.code}</small></td>
        <td>{siteNames[site]}</td><td>{model.standardId ?? '未识别'}</td><td>{active ? missing_since ? '待确认缺失' : '在线' : '已下线'}</td></tr>)}
    </Table> : <p className="empty surface muted">{term ? '没有匹配的模型' : '暂无已入库模型'}</p>}
    <Pager start={start} step={40} more={data.more} filter={{ ...(site ? { site } : {}), ...(term ? { q: term } : {}) }}/></>;
}
