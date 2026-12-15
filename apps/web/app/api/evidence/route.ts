import { quoteEvidence, withReadStore } from '../../../../../src/read-store';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const batch = params.get('batch');
  const source = params.get('source');
  const pointer = params.get('pointer');
  if (!batch || !source || pointer === null) return Response.json({ error: 'invalid_evidence_reference' }, { status: 400 });
  try {
    const evidence = withReadStore((db, root) => quoteEvidence(db, root, batch, source, pointer));
    return evidence ? Response.json(evidence) : Response.json({ error: 'evidence_not_found' }, { status: 404 });
  } catch {
    return Response.json({ error: 'evidence_unavailable' }, { status: 409 });
  }
}
