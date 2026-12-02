// Realistic player sessions for Đại Chiến Thú Cưng (asynchronous single-player online).
// Each VU = one concurrent player: registers once, then plays with human think time (watching battle animations,
// browsing screens). No health-check-only traffic.
//   k6 run -e BASE=https://staging.example.com -e VUS=2000 -e HOLD=60m load-tests/k6/player.js
// Server must run with staging limits (LIMIT_REGISTER_PER_HOUR etc.) because all VUs share few source IPs.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
const uuidv4 = () => `${__VU}-${__ITER}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

const BASE = __ENV.BASE || 'http://127.0.0.1:8080';
const VUS = Number(__ENV.VUS || 100);
const RAMP = __ENV.RAMP || '2m';
const HOLD = __ENV.HOLD || '5m';
const THINK = Number(__ENV.THINK || 1);   // 1 = realistic think time; lower only for stress tests

export const options = {
  scenarios: { players: { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: RAMP, target: VUS }, { duration: HOLD, target: VUS }, { duration: '30s', target: 0 }], gracefulRampDown: '30s' } },
  thresholds: {
    'http_req_duration{kind:read}': ['p(95)<250'],
    'http_req_duration{kind:tx}': ['p(95)<500'],
    'http_req_duration{kind:battle}': ['p(95)<800'],
    unexpected_errors: ['rate<0.001'],
  },
  discardResponseBodies: false,
};
const unexpected = new Counter('unexpected_errors');
const battleMs = new Trend('battle_ms', true);
const EXPECTED = new Set([409, 429]);   // + 404 for visits to random UIDs that do not exist   // game-rule conflicts (no attempts left, not ready…) and rate limits are expected outcomes

let tok = null, pets = [], highest = 0;
const hdr = (idem) => ({ headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}`, ...(idem ? { 'idempotency-key': uuidv4() } : {}) } });
function req(method, path, body, kind, idem) {
  const r = http.request(method, BASE + path, method === 'GET' ? null : JSON.stringify(body ?? {}), { ...hdr(idem), tags: { kind, name: path.replace(/\d+/g, ':n') } });
  if (r.status >= 400 && !EXPECTED.has(r.status) && !(r.status === 404 && path.endsWith('/home'))) unexpected.add(1, { path, status: String(r.status) });
  return r;
}
const think = (a, b) => sleep((a + Math.random() * (b - a)) * THINK);

function onboard() {
  const email = `lt_${__VU}_${Date.now()}_${Math.floor(Math.random() * 1e6)}@load.test`;
  const r = http.post(BASE + '/v1/auth/register', JSON.stringify({ email, password: 'taiKhoan123', device: 'k6' }), { headers: { 'content-type': 'application/json' }, tags: { kind: 'tx', name: 'register' } });
  if (!check(r, { registered: (x) => x.status === 200 })) { unexpected.add(1, { path: 'register', status: String(r.status) }); sleep(5); return false; }
  tok = r.json('accessToken');
  req('POST', '/v1/character', { name: `LT${__VU}x${Math.floor(Math.random() * 1e7)}`, gender: __VU % 2 ? 'nam' : 'nu' }, 'tx');
  const o = req('POST', '/v1/eggs/open', { eggId: 'trung_thuong', count: 3 }, 'tx', true);
  pets = o.status === 200 ? o.json('results').map((x) => x.id) : [];
  if (pets.length) for (const m of ['adventure', 'tower', 'boss', 'arena_defense', 'arena_attack']) req('PUT', `/v1/teams/${m}`, { slots: [...pets, 0, 0, 0] }, 'tx');
  req('POST', '/v1/arena/defense', null, 'tx');
  return true;
}

export default function () {
  if (!tok && !onboard()) return;
  // one "session loop" ≈ 2–4 requests per minute per player, like a real idle RPG player
  const me = req('GET', '/v1/me', null, 'read');
  if (me.status === 200) highest = me.json('character.highest_stage') || highest;
  think(5, 15);
  req('GET', '/v1/adventure', null, 'read');
  think(3, 8);
  const n = highest + 1;
  const t0 = Date.now();
  const b = req('POST', '/v1/adventure/battle', { n }, 'battle', true);
  battleMs.add(Date.now() - t0);
  if (b.status === 200 && b.json('firstClear')) highest = n;
  think(10, 25);   // watching the battle playback
  const roll = Math.random();
  if (roll < 0.25 && pets.length) req('POST', `/v1/pets/${pets[0]}/level-up`, { levels: 1 }, 'tx', true);
  else if (roll < 0.40) { req('GET', '/v1/missions', null, 'read'); think(2, 5); req('POST', '/v1/missions/claim', { id: 'd_battle' }, 'tx'); }
  else if (roll < 0.50) req('POST', '/v1/idle/claim', null, 'tx', true);
  else if (roll < 0.60) req('GET', `/v1/leaderboards/${['stage', 'tower', 'power', 'charm'][Math.floor(Math.random() * 4)]}`, null, 'read');
  else if (roll < 0.68) req('GET', `/v1/players/${10000001 + Math.floor(Math.random() * 1000)}/home`, null, 'read');
  else if (roll < 0.74) req('POST', '/v1/boss/attack', null, 'battle', true);
  else if (roll < 0.80) { const a = req('GET', '/v1/arena', null, 'read'); const o = a.status === 200 ? a.json('opponents') : []; if (o && o.length) { think(3, 6); req('POST', '/v1/arena/attack', { uid: o[0].uid }, 'battle', true); } }
  else if (roll < 0.86) req('GET', '/v1/mail', null, 'read');
  else if (roll < 0.91) req('POST', '/v1/eggs/open', { eggId: 'trung_thuong', count: 1 }, 'tx', true);
  else if (roll < 0.95) req('GET', '/v1/equipment', null, 'read');
  else req('POST', '/v1/tower/battle', { n: 1 }, 'battle', true);
  think(8, 20);
}
