import type { APIRoute } from 'astro';
import { newCode, ready, session, startSession, tooMany } from '../../../lib/consistency/auth';
import { body, json } from '../../../lib/consistency/http';
import { camp, dayOf, invite, join, leave, nudge, pause, saveProfile, signup } from '../../../lib/consistency/people';

export const prerender = false;
const out = () => json({ error: 'Signed out' }, 401);

export const GET: APIRoute = async ({ cookies, url }) => {
  const me = session(cookies);
  return me ? json(await camp(me.uid, dayOf(url.searchParams.get('d')))) : out();
};

export const POST: APIRoute = async (ctx) => {
  const { request, cookies } = ctx;
  if (!ready()) return json({ error: 'Not configured' }, 503);
  const b = await body(request);
  if (!b) return json({ error: 'Bad request' }, 400);
  const today = dayOf(b.d);
  const me = session(cookies);
  if (b.act === 'signup') { // l'unica azione permessa a chi non è entrato
    if (me) return json({ error: 'Already in' }, 400);
    if (await tooMany('signup', ctx.clientAddress)) return json({ error: 'wait' }, 429);
    const r = await signup(b.token, b.name, today);
    if (typeof r === 'string') return json({ error: r }, 400);
    startSession(cookies, r.uid);
    return json({ code: r.code });
  }
  if (!me) return out();
  const who = typeof b.who === 'string' ? b.who : me.uid;
  switch (b.act) {
    case 'profile': await saveProfile(me.uid, b.name, b.look); break;
    case 'invite': return json({ token: await invite(me.uid, today) });
    case 'nudge': return json({ result: await nudge(me.uid, b.who, today) });
    case 'join': { const r = await join(me.uid, b.token, today); if (r !== 'ok') return json({ error: r }, 400); break; }
    case 'pause': if (!(await pause(me.uid, who, b.on === true, today))) return json({ error: 'No' }, 403); break;
    case 'leave': if (!(await leave(me.uid, who))) return json({ error: 'No' }, 403); break;
    case 'code': return me.uid === 'me' ? json({ error: 'No' }, 400) : json({ code: await newCode(me.uid) }); // il tuo è ACCESS_CODE
    default: return json({ error: 'Bad request' }, 400);
  }
  return json(await camp(me.uid, today));
};
