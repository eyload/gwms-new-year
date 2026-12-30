const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const env = process.env;
const DEV = env.DEV === '1';
const TOKEN = env.BOT_TOKEN || '';
const TESTERS = (env.TESTER_IDS || '').split(',');
const START = Date.parse(env.START_AT || '2026-12-31T00:00:00+04:00');
const END = Date.parse(env.END_AT || '2027-01-05T23:59:59+04:00');
if (!DEV && !TOKEN) { console.error('Нужен BOT_TOKEN (или DEV=1 для локальной проверки)'); process.exit(1); }

const db = new DatabaseSync(env.DB_PATH || path.join(__dirname, 'quest.db'));
db.exec(`CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, name TEXT, data TEXT NOT NULL, updated INTEGER);
CREATE TABLE IF NOT EXISTS rewards(player TEXT PRIMARY KEY, idx INTEGER, text TEXT, at INTEGER)`);
const REWARDS = JSON.parse(fs.readFileSync(path.join(__dirname, 'rewards.json')));

// Проверка подписи Telegram Mini App
function auth(req) {
  const raw = req.headers['x-init-data'];
  if (raw && TOKEN) {
    const p = new URLSearchParams(raw), hash = p.get('hash') || ''; p.delete('hash');
    const check = [...p].map(([k, v]) => `${k}=${v}`).sort().join('\n');
    const key = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
    const mine = crypto.createHmac('sha256', key).update(check).digest('hex');
    if (mine.length === hash.length && crypto.timingSafeEqual(Buffer.from(mine), Buffer.from(hash))
        && Date.now() / 1000 - Number(p.get('auth_date')) < 86400) {
      const u = JSON.parse(p.get('user'));
      return { id: String(u.id), name: u.username || u.first_name || '', username: u.username };
    }
  }
  if (DEV && req.headers['x-dev-user']) return { id: 'dev-' + req.headers['x-dev-user'], name: 'dev' };
  return null;
}

const fresh = () => ({ started: false, stage: 0, items: [], journal: [], flags: {} });
function load(u) {
  const row = db.prepare('SELECT data FROM players WHERE id=?').get(u.id);
  return row ? JSON.parse(row.data) : fresh();
}
function save(u, s) {
  db.prepare(`INSERT INTO players VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, data=excluded.data, updated=excluded.updated`)
    .run(u.id, u.name, JSON.stringify(s), Date.now());
}

// Все решения живут только здесь, в браузер они не попадают
function act(s, type, value) {
  const note = t => { if (!s.journal.includes(t)) s.journal.push(t); };
  const win = (item, clue) => { if (item) s.items.push(item); note(clue); s.stage++; return { ok: true, item }; };
  const no = message => ({ ok: false, message });
  switch (`${s.stage}:${type}`) {
    case '0:board': s.flags.board = true; return { ok: true };
    case '0:train':
      if (!s.flags.board) return no('Сначала посмотри на табло.');
      return value === 'gwms' ? win('ticket', '09:11 — экспресс GWMS') : no('Это не тот поезд. Сверься с табло.');
    case '1:suitcase': return value === 'pink' ? win('compass', 'Розовый чемодан — компас') : no('В этом чемодане чужие вещи. Проверь бирки.');
    case '2:bridge': s.flags.bridge = true; note('Мост: на стене рядом что-то есть'); return { ok: true, message: 'На стене проступила стрелка.' };
    case '2:arrow': return s.flags.bridge ? win('postcard', 'Стрелка у моста') : no('Сначала найди мост.');
    case '3:time': return value === '00:15' ? win('key', 'Ответ часов — 00:15') : no('Механизм молчит. Посмотри, как растёт время.');
    case '4:door': return value === 'pink' ? win('clock', 'Розовая дверь — получатель') : no('Ключ не поворачивается.');
    case '5:letter': if (!s.flags.letter) { s.flags.letter = true; s.items.push('letter'); } return { ok: true };
    case '5:parcel': return s.flags.letter ? win(null, 'Посылка доставлена') : no('Сначала прочитай письмо.');
  }
  return no('Сейчас это недоступно.');
}

function claim(u) {
  const old = db.prepare('SELECT text FROM rewards WHERE player=?').get(u.id);
  if (old) return old.text;
  // Код синхронный и процесс один, поэтому две выдачи не пересекаются
  const used = i => db.prepare('SELECT COUNT(*) n FROM rewards WHERE idx=?').get(i).n;
  const free = REWARDS.map((r, i) => ({ ...r, i, left: r.quantity == null ? Infinity : r.quantity - used(i) })).filter(r => r.left > 0);
  if (!free.length) return null;
  // weight — относительная частота выпадения
  let n = Math.random() * free.reduce((a, r) => a + (r.weight ?? 1), 0);
  const pick = free.find(r => (n -= r.weight ?? 1) < 0) || free[free.length - 1];
  db.prepare('INSERT INTO rewards VALUES(?,?,?,?)').run(u.id, pick.i, pick.text, Date.now());
  notify(u, pick.text);
  return pick.text;
}

// Владелец получает от бота сообщение о каждом выигрыше: так не подделать приз скриншотом
function notify(u, text) {
  if (!env.OWNER_ID || !TOKEN) return;
  fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.OWNER_ID, text: `🎁 ${u.username ? '@' + u.username : u.name} (ID ${u.id}) получил приз: ${text.split('\n')[0]}` }) })
    .then(r => r.ok || console.error('notify', r.status), e => console.error('notify', e.message));
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const PUB = path.join(__dirname, 'public');
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };

http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (!url.startsWith('/api/')) {
    const file = path.join(PUB, path.normalize(url === '/' ? '/index.html' : url));
    if (!file.startsWith(PUB + path.sep)) { res.writeHead(404); return res.end(); }
    return fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  }
  let body = '';
  req.on('data', c => { body += c; if (body.length > 2000) req.destroy(); });
  req.on('end', () => {
    try {
      if (req.method !== 'POST') return send(res, 405, {});
      const u = auth(req);
      if (!u) return send(res, 401, { error: 'auth' });
      const now = Date.now();
      const test = DEV || TESTERS.includes(u.id);
      if (!test && now < START) return send(res, 403, { error: 'early', start: START });
      const s = load(u);
      const claimed = db.prepare('SELECT text FROM rewards WHERE player=?').get(u.id);
      if (!test && now > END && !claimed) return send(res, 403, { error: 'ended' });
      let result = {};
      const b = body ? JSON.parse(body) : {};
      if (url === '/api/start') { s.started = true; save(u, s); }
      else if (url === '/api/act') { result = act(s, String(b.type), String(b.value || '')); s.started = true; save(u, s); }
      else if (url === '/api/reward') {
        if (s.stage < 6) return send(res, 403, { error: 'not-finished' });
        const reward = claim(u);
        return send(res, 200, { state: s, reward, soldOut: !reward });
      } else if (url !== '/api/state') return send(res, 404, {});
      send(res, 200, { state: s, result, reward: claimed ? claimed.text : null });
    } catch (e) { console.error(e); send(res, 400, { error: 'bad-request' }); }
  });
}).listen(env.PORT || 3000, () => console.log('quest on', env.PORT || 3000));
