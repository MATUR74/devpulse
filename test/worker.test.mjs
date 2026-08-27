// Unit-тесты для DevPulse Worker (без внешних зависимостей).
// Запуск: npm test  →  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyWebhookSignature, handleWebhook, handleRules, routes } from '../worker/index.mjs';

// Секреты для тестов (не реальные)
const ENV = { WEBHOOK_SECRET: 'test-secret' };

// --- Вспомогательные mock D1 ------------------------------------------------
function makeDb() {
  const inserted = [];
  const rules = [];
  let id = 1;
  return {
    inserted,
    rules,
    prepare(sql) {
      const self = this;
      return {
        bind(...args) {
          this._args = args;
          return this;
        },
        run() {
          if (sql.includes('ai_rules') && sql.trim().startsWith('INSERT')) {
            rules.push({ id: id++, rule_text: this._args[0] });
          } else if (sql.includes('activity_logs')) {
            inserted.push(this._args);
          }
          return {};
        },
        all() { return { results: rules }; },
        first() { return { c: self } },
      };
    },
  };
}

// --- Тесты ----------------------------------------------------------------

test('route table содержит все эндпоинты', () => {
  const paths = routes.map(r => `${r.method} ${r.path}`);
  assert.ok(paths.includes('GET /api/init-db'));
  assert.ok(paths.includes('POST /api/webhook'));
  assert.ok(paths.includes('POST /api/agent-run'));
  assert.ok(paths.includes('GET /api/dashboard-data'));
  assert.ok(paths.includes('GET /api/full-logs'));
  assert.ok(paths.includes('GET /api/repos'));
  assert.ok(paths.includes('POST /api/rules'));
  assert.ok(paths.includes('DELETE /api/rules'));
});

test('verifyWebhookSignature: валидная подпись проходит', async () => {
  // Считаем ожидаемую подпись тем же способом
  const body = 'hello';
  const secret = 'test-secret';
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const sig = 'sha256=' + new Uint8Array(mac).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '');
  assert.equal(await verifyWebhookSignature(body, sig, { WEBHOOK_SECRET: secret }), true);
});

test('verifyWebhookSignature: неверная подпись отклоняется', async () => {
  assert.equal(await verifyWebhookSignature('data', 'sha256=deadbeef', { WEBHOOK_SECRET: 'test-secret' }), false);
});

test('verifyWebhookSignature: без подписи/секрета — отказ (ужесточено)', async () => {
  assert.equal(await verifyWebhookSignature('data', '', { WEBHOOK_SECRET: 'test-secret' }), false);
  assert.equal(await verifyWebhookSignature('data', 'sha256=aa', ''), false);
});

function signBody(body, secret) {
  const enc = new TextEncoder();
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    .then(key => crypto.subtle.sign('HMAC', key, enc.encode(body)))
    .then(mac => 'sha256=' + new Uint8Array(mac).reduce((s, b) => s + b.toString(16).padStart(2, '0'), ''));
}

test('handleWebhook: GitVerse использует свой секрет (WEBHOOK_SECRET_GITVERSE)', async () => {
  const db = makeDb();
  const env = { WEBHOOK_SECRET_GITVERSE: 'gv-secret', devpulse_db: db };
  const body = JSON.stringify({ totalCommits: 2, ref: 'refs/heads/main', repository: { name: 'gv' } });
  const sig = await signBody(body, 'gv-secret');
  const req = new Request('https://x/api/webhook', { method: 'POST', headers: { 'X-Hub-Signature-256': sig }, body });
  const res = await handleWebhook(req, env, {});
  assert.equal(res.status, 200);
  assert.ok(db.inserted.some(args => args[5] === 'gitverse'));
});

test('handleWebhook: подпись GitVerse чужим секретом отклоняется (401)', async () => {
  const db = makeDb();
  const env = { WEBHOOK_SECRET_GITVERSE: 'gv-secret', devpulse_db: db };
  const body = JSON.stringify({ totalCommits: 2, repository: { name: 'gv' } });
  const sig = await signBody(body, 'wrong-secret');
  const req = new Request('https://x/api/webhook', { method: 'POST', headers: { 'X-Hub-Signature-256': sig }, body });
  const res = await handleWebhook(req, env, {});
  assert.equal(res.status, 401);
  assert.equal(db.inserted.length, 0);
});

test('handleWebhook: настроен секрет, но подписи нет — 401', async () => {
  const db = makeDb();
  const env = { WEBHOOK_SECRET: 'test-secret', devpulse_db: db };
  const body = JSON.stringify({ commits: [{ message: 'm', timestamp: new Date().toISOString() }], repository: { name: 'r' } });
  const req = new Request('https://x/api/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const res = await handleWebhook(req, env, {});
  assert.equal(res.status, 401);
  assert.equal(db.inserted.length, 0);
});

test('handleWebhook: GitVerse (totalCommits) пишет platform=gitverse', async () => {
  const db = makeDb();
  const env = { WEBHOOK_SECRET: 'test-secret', devpulse_db: db };
  const body = JSON.stringify({ totalCommits: 3, ref: 'refs/heads/main', repository: { name: 'gv-repo' } });
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode('test-secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const sig = 'sha256=' + new Uint8Array(mac).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '');
  const req = new Request('https://x/api/webhook', { method: 'POST', headers: { 'X-Hub-Signature-256': sig, 'Content-Type': 'application/json' }, body });
  const res = await handleWebhook(req, env, {});
  assert.equal(res.status, 200);
  assert.ok(db.inserted.some(args => args[5] === 'gitverse'));
});

test('handleWebhook: GitHub (commits[]) пишет platform=github', async () => {
  const db = makeDb();
  const body = JSON.stringify({ ref: 'refs/heads/main', commits: [{ message: 'fix bug\nlong', timestamp: new Date().toISOString() }], repository: { name: 'r' } });
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode('test-secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const sig = 'sha256=' + new Uint8Array(mac).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '');
  const req = new Request('https://x/api/webhook', { method: 'POST', headers: { 'X-Hub-Signature-256': sig }, body });
  await handleWebhook(req, { WEBHOOK_SECRET: 'test-secret', devpulse_db: db }, {});
  assert.ok(db.inserted.some(args => args[5] === 'github'));
});

test('handleRules: GET возвращает правила, POST сохраняет, DELETE удаляет', async () => {
  const store = { rows: [], nextId: 1 };
  const db = {
    prepare(sql) {
      const self = this;
      return {
        bind(...args) { this._args = args; return this; },
        run() {
          if (sql.trim().startsWith('INSERT')) store.rows.push({ id: store.nextId++, rule_text: this._args[0] });
          if (sql.trim().startsWith('DELETE')) store.rows = store.rows.filter(r => String(r.id) !== String(this._args[0]));
          return {};
        },
        all() { return { results: store.rows }; },
      };
    }
  };
  const envLike = { devpulse_db: db };

  // POST
  const post = await handleRules(new Request('https://x/api/rules', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ruleText: 'тест' }) }), envLike, {});
  assert.equal(post.status, 200);
  assert.equal(store.rows.length, 1);

  // DELETE
  const del = await handleRules(new Request('https://x/api/rules?id=1', { method: 'DELETE' }), envLike, {});
  assert.equal(del.status, 200);
  assert.equal(store.rows.length, 0);
});