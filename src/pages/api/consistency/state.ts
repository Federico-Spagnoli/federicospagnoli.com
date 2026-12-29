import type { APIRoute } from 'astro';
import { sessionExpiry } from '../../../lib/consistency/auth';
import { body, json } from '../../../lib/consistency/http';
import { readBackups, readState, writeState } from '../../../lib/consistency/state';

export const prerender = false;

export const GET: APIRoute = async ({ cookies, url }) => // ?backups: le copie degli ultimi sette giorni
  sessionExpiry(cookies) ? json(url.searchParams.has('backups') ? await readBackups() : await readState()) : json({ error: 'Signed out' }, 401);

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sessionExpiry(cookies)) return json({ error: 'Signed out' }, 401);
  const rejected = await writeState(await body(request));
  return rejected ? json({ ok: true, rejected }) : json({ error: 'Bad request' }, 400);
};
