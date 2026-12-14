// Zdieľaný stav registra (stavy projektov a odškrtnuté úlohy) pre všetky zariadenia.
// Úložisko: Upstash Redis pripojený cez Vercel → Storage. Premenné prostredia doplní Vercel sám.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const HASH = 'dotacny-register:state';

const STATUSES = ['Nezačaté', 'Rozpracované', 'Podané', 'Schválené', 'Zamietnuté', 'Nepodáme'];
const KEY_RE = /^(st|task|amt|dt):[a-z0-9]{1,20}:[\p{L}0-9 ]{1,30}$/u;

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd)
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).result;
}

function valid(k, v) {
  if (typeof k !== 'string' || typeof v !== 'string' || !KEY_RE.test(k)) return false;
  if (k.startsWith('st:')) return STATUSES.includes(v);
  if (k.startsWith('amt:')) return /^[1-9][0-9]{0,8}$/.test(v);
  if (k.startsWith('dt:')) return /^20[0-9]{2}-[01][0-9]-[0-3][0-9]$/.test(v);
  return v === '0' || v === '1';
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(503).json({ error: 'storage-not-configured' });
  try {
    if (req.method === 'GET') {
      const flat = (await redis(['HGETALL', HASH])) || [];
      const state = {};
      for (let i = 0; i < flat.length; i += 2) state[flat[i]] = flat[i + 1];
      return res.status(200).json({ state });
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const { k, v } = body;
      if (!valid(k, v)) return res.status(400).json({ error: 'invalid' });
      await redis(['HSET', HASH, k, v]);
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  } catch (e) {
    return res.status(502).json({ error: 'storage-error' });
  }
};
