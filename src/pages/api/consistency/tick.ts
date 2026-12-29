// Chiamata ogni 5 minuti da QStash (vedi push.ts). Senza la chiave giusta non fa nulla.
import type { APIRoute } from 'astro';
import { isCron, ready } from '../../../lib/consistency/auth';
import { json } from '../../../lib/consistency/http';
import { tick } from '../../../lib/consistency/push';

export const prerender = false;

export const GET: APIRoute = async ({ request }) =>
  ready() && isCron(request.headers.get('authorization')) ? json({ sent: await tick() }) : json({ error: 'No' }, 401);
