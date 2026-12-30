import type { APIRoute } from 'astro';
import { session } from '../../../lib/consistency/auth';
import { body, json } from '../../../lib/consistency/http';
import { readBackups, readState, writeState } from '../../../lib/consistency/state';

export const prerender = false;

export const GET: APIRoute = async ({ cookies, url }) => { // ?backups: le copie degli ultimi sette giorni
  const me = session(cookies);
  if (!me) return json({ error: 'Signed out' }, 401);
  return json(url.searchParams.has('backups') ? await readBackups(me.uid) : await readState(me.uid));
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const me = session(cookies);
  if (!me) return json({ error: 'Signed out' }, 401);
  // Modifiche rimaste su questo dispositivo da un altro account: non devono finire in questo
  if ((request.headers.get('x-user') ?? me.uid) !== me.uid) return json({ error: 'Signed out' }, 401);
  const rejected = await writeState(me.uid, await body(request));
  return rejected ? json({ ok: true, rejected }) : json({ error: 'Bad request' }, 400);
};
