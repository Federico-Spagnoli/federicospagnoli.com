// Upstash Redis via REST, senza librerie. In `npm run dev`, se le chiavi
// mancano, usa un file locale (.data/2027.json) ignorato da git.
import { getSecret } from 'astro:env/server';

type Arg = string | number;
const FILE = '.data/2027.json';

const creds = () => ({
  url: getSecret('KV_REST_API_URL') || getSecret('UPSTASH_REDIS_REST_URL'),
  token: getSecret('KV_REST_API_TOKEN') || getSecret('UPSTASH_REDIS_REST_TOKEN'),
});
export const storeReady = () => import.meta.env.DEV || !!(creds().url && creds().token);

export const storeToken = () => creds().token ?? '';

export async function redis<T = unknown>(...cmd: Arg[]): Promise<T> {
  const { url, token } = creds();
  if (!url || !token) {
    if (import.meta.env.DEV) return devStore(cmd) as Promise<T>;
    throw new Error('2027: Redis is not configured');
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
    signal: AbortSignal.timeout(8000),
  });
  const data = (await res.json()) as { result?: T; error?: string };
  if (!res.ok || data.error) throw new Error(`2027: Redis ${cmd[0]} failed (${res.status}) ${data.error ?? ''}`);
  return data.result as T;
}

// Solo i pochi comandi usati qui. Una richiesta alla volta, per non perdere scritture.
let queue: Promise<unknown> = Promise.resolve();
function devStore(cmd: Arg[]) {
  const job = queue.then(() => run(cmd));
  queue = job.catch(() => {});
  return job;
}
async function run([name, key, ...args]: Arg[]) {
  const fs = await import('node:fs/promises');
  type Db = { hash: Record<string, Record<string, string>>; kv: Record<string, { v: string; exp: number }> };
  const db: Db = await fs.readFile(FILE, 'utf8').then(JSON.parse).catch((e) => {
    if (e.code === 'ENOENT') return { hash: {}, kv: {} };
    throw e;
  });
  const k = String(key);
  const live = db.kv[k] && db.kv[k].exp > Date.now() ? db.kv[k] : undefined;
  let out: unknown = null;
  switch (name) {
    case 'HGETALL': return Object.entries(db.hash[k] ?? {}).flat();
    case 'HLEN': return Object.keys(db.hash[k] ?? {}).length;
    case 'HGET': return db.hash[k]?.[String(args[0])] ?? null;
    case 'HSET':
      db.hash[k] ??= {};
      out = String(args[0]) in db.hash[k] ? 0 : 1;
      for (let i = 0; i < args.length; i += 2) db.hash[k][String(args[i])] = String(args[i + 1]);
      break;
    case 'HDEL': for (const f of args) delete db.hash[k]?.[String(f)]; break;
    case 'SET': { // SET k v [EX s] [NX]
      if (args.includes('NX') && live) return null;
      const ex = args.indexOf('EX');
      db.kv[k] = { v: String(args[0]), exp: ex < 0 ? 8e15 : Date.now() + Number(args[ex + 1]) * 1000 };
      out = 'OK';
      break;
    }
    case 'GET': return live?.v ?? null;
    case 'DEL': out = live || db.hash[k] ? 1 : 0; delete db.kv[k]; delete db.hash[k]; break;
    case 'INCR':
      db.kv[k] = { v: String(Number(live?.v ?? 0) + 1), exp: live?.exp ?? Infinity };
      out = Number(db.kv[k].v);
      if (db.kv[k].exp === Infinity) db.kv[k].exp = Date.now() + 36e5;
      break;
    case 'EXPIRE': if (live) live.exp = Date.now() + Number(args[0]) * 1000; break;
    default: throw new Error(`2027: dev store does not support ${name}`);
  }
  await fs.mkdir('.data', { recursive: true });
  await fs.writeFile(`${FILE}.new`, JSON.stringify(db, null, 1));
  await fs.rename(`${FILE}.new`, FILE); // mai un file scritto a metà
  return out;
}
