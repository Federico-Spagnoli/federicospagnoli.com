import type { APIRoute } from 'astro';
import { sessionExpiry } from '../../../lib/consistency/auth';
import { body, json } from '../../../lib/consistency/http';
import { publicKey, scheduled, subscribe, unsubscribe } from '../../../lib/consistency/push';

export const prerender = false;

export const GET: APIRoute = async ({ cookies }) =>
  sessionExpiry(cookies) ? json({ key: await publicKey(), scheduled: scheduled() }) : json({ error: 'Signed out' }, 401);

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sessionExpiry(cookies)) return json({ error: 'Signed out' }, 401);
  return (await subscribe(await body(request), request.headers.get('origin')))
    ? json({ ok: true, scheduled: scheduled() }) : json({ error: 'Bad request' }, 400);
};

export const DELETE: APIRoute = async ({ request, cookies }) => {
  if (!sessionExpiry(cookies)) return json({ error: 'Signed out' }, 401);
  await unsubscribe((await body(request))?.endpoint);
  return json({ ok: true });
};
