import { auditLog, isSite, modelDetail, modelIndex, withReadStore } from '../../../../../src/read-store';
import { offset } from '../../query';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const site = query.get('site');
  const code = query.get('code');
  const start = offset(query.get('offset'));
  if ((site !== null && !isSite(site)) || (code !== null && !isSite(site))) return Response.json({ error: 'invalid_filter' }, { status: 400 });
  if (code && isSite(site)) {
    const detail = withReadStore((db) => modelDetail(db, site, code, start));
    return detail ? Response.json(detail) : Response.json({ error: 'model_not_found' }, { status: 404 });
  }
  if (query.get('view') === 'audit') return Response.json(withReadStore((db) => auditLog(db, start)) ?? { runs: [], events: [], more: false });
  return Response.json(withReadStore((db) => modelIndex(db, { site: site ?? undefined, q: query.get('q') ?? undefined, offset: start })) ??
    { models: [], states: [], more: false });
}
