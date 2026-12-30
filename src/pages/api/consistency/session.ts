import type { APIRoute } from 'astro';
import { checkCode, endSession, ready, startSession } from '../../../lib/consistency/auth';
import { body, json } from '../../../lib/consistency/http';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  if (!ready()) return json({ error: 'Not configured' }, 503);
  const code = (await body(request))?.code;
  if (typeof code !== 'string' || code.length > 200) return json({ error: 'Bad request' }, 400);
  const result = await checkCode(code, clientAddress);
  if (typeof result === 'string') return json({ error: result }, result === 'wait' ? 429 : 401);
  startSession(cookies, result.uid);
  return json({ ok: true });
};

export const DELETE: APIRoute = ({ cookies }) => {
  endSession(cookies);
  return json({ ok: true });
};
