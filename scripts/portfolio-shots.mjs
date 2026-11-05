// Пакет скриншотов для портфолио и PDF-презентации.
//
//   node scripts/portfolio-shots.mjs
//   node scripts/portfolio-shots.mjs --out "D:\Desktop\presentation-pack\presentation\screenshots-devpulse"
//   node scripts/portfolio-shots.mjs --only dashboard,agent-sync
//
// Запускает Edge в headless, логинится локальным паролем из .env,
// снимает фиксированные вьюпорты и раскладывает PNG по папкам:
//
//   hero/    2560×1440   главный экран 16:9
//   cards/   1180×940    кадры под рамки .shot в слайдах
//   mobile/   780×1688   390×844 @2x
//   manifest.json        что на снимке и где используется
//   index.html           контактный лист для проверки глазами
//
// Прод не затрагивается: только локальный dev-сервер и локальный Worker.

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9334;
const BASE = 'http://localhost:5173/';

function readEnv(file = '.env') {
  if (!fs.existsSync(file)) throw new Error(`Файл ${file} не найден`);
  const result = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) result[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return result;
}

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const OUT = path.resolve(argValue('out', 'screenshots/portfolio'));
const ONLY = argValue('only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const password = readEnv().AUTH_PASSWORD;
if (!password) throw new Error('AUTH_PASSWORD не найден в .env');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wanted = (slug) => ONLY.length === 0 || ONLY.includes(slug);

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const pending = new Map();
    const listeners = new Map();
    let seq = 0;

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      } else if (msg.method) {
        const handlers = listeners.get(msg.method) || [];
        listeners.delete(msg.method);
        for (const fn of handlers) fn(msg.params || {});
      }
    };
    ws.onerror = (err) => reject(err);
    ws.onopen = () => resolve({
      send(method, params = {}) {
        const id = ++seq;
        ws.send(JSON.stringify({ id, method, params }));
        return new Promise((res, rej) => pending.set(id, { resolve: res, reject: rej }));
      },
      once(method) {
        return new Promise((res) => {
          listeners.set(method, [...(listeners.get(method) || []), res]);
        });
      },
      close() { ws.close(); }
    });
  });
}

async function findTarget() {
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch { /* браузер ещё стартует */ }
    await sleep(250);
  }
  throw new Error('Не дождался отладочного порта Edge');
}

function pngSize(buffer) {
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devpulse-pack-'));
const edge = spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--no-first-run',
  '--no-default-browser-check',
  '--force-device-scale-factor=1',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${userDataDir}`,
  'about:blank'
], { stdio: 'ignore' });

for (const dir of ['hero', 'cards', 'mobile']) fs.mkdirSync(path.join(OUT, dir), { recursive: true });

const manifest = [];
let cdp;

try {
  const target = await findTarget();
  cdp = await connect(target.webSocketDebuggerUrl);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('DOM.enable');

  const evaluate = async (expression) => {
    const res = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || 'evaluate failed');
    return res.result?.value;
  };

  const setViewport = (width, height, { mobile = false, dpr = 2 } = {}) =>
    cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });

  const waitForText = async (text, timeout = 30000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (await evaluate(`document.body ? document.body.innerText.includes(${JSON.stringify(text)}) : false`)) return;
      await sleep(200);
    }
    throw new Error(`Не дождался текста: ${text}`);
  };

  const navigate = async (url) => {
    const loaded = cdp.once('Page.loadEventFired');
    await cdp.send('Page.navigate', { url });
    await loaded;
  };

  const reload = async () => {
    const loaded = cdp.once('Page.loadEventFired');
    await cdp.send('Page.reload', { ignoreCache: false });
    await loaded;
  };

  // Гасим анимации и курсор: кадр должен быть одинаковым при каждом прогоне.
  const freeze = async () => {
    await evaluate(`
      (() => {
        const id = 'portfolio-freeze';
        if (document.getElementById(id)) return;
        const style = document.createElement('style');
        style.id = id;
        style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' +
          'html{scroll-behavior:auto!important}';
        document.head.appendChild(style);
      })()
    `);
  };

  // capture: сохраняет PNG и проверяет, что размер ровно ожидаемый.
  const capture = async (file, { cssW, cssH, dpr = 2, scale = null, fullPage = false, scrollTo = null } = {}) => {
    if (typeof scrollTo === 'number') {
      await evaluate(`window.scrollTo(0, ${scrollTo})`);
      await sleep(120);
    }
    const params = { format: 'png', captureBeyondViewport: fullPage };
    let expected;
    if (fullPage) {
      const metrics = await cdp.send('Page.getLayoutMetrics');
      const size = metrics.cssContentSize;
      params.clip = { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 };
      expected = { width: Math.ceil(size.width) * dpr, height: Math.ceil(size.height) * dpr };
    } else if (scale !== null) {
      // clip задаётся в координатах документа, поэтому прибавляем текущий скролл:
      // иначе Chrome отдаёт белое поле над отрисованной областью.
      const pos = JSON.parse(await evaluate('JSON.stringify({ x: window.scrollX, y: window.scrollY })'));
      params.clip = { x: pos.x, y: pos.y, width: cssW, height: cssH, scale };
      expected = { width: Math.round(cssW * scale * dpr), height: Math.round(cssH * scale * dpr) };
    } else {
      expected = { width: cssW * dpr, height: cssH * dpr };
    }
    const { data } = await cdp.send('Page.captureScreenshot', params);
    const buffer = Buffer.from(data, 'base64');
    const target = path.join(OUT, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, buffer);
    const actual = pngSize(buffer);
    const mark = actual.width === expected.width && actual.height === expected.height ? '✓' : '!';
    console.log(`${mark} ${file}  ${actual.width}×${actual.height} (ожидалось ${expected.width}×${expected.height})`);
    return { file, ...actual };
  };

  const desc = (text) => evaluate(`(() => {
    const all = [...document.querySelectorAll('h1,h2,h3,h4,p,span,div')].filter(e => e.textContent.trim() === ${JSON.stringify(text)});
    const el = all.find(e => /^H[1-4]$/.test(e.tagName)) || all.find(e => e.childElementCount === 0) || all[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return JSON.stringify({ top: r.top + window.scrollY, left: r.left });
  })()`);

  const scrollToAnchor = async (text, offset = 24) => {
    const pos = await desc(text);
    if (!pos) return false;
    const { top } = JSON.parse(pos);
    await evaluate(`window.scrollTo(0, ${Math.max(0, top - offset)})`);
    await sleep(250);
    return true;
  };

  const clickNav = (label) => evaluate(`(() => {
    const b = [...document.querySelectorAll('nav button')].find(el => el.textContent.trim() === ${JSON.stringify(label)});
    if (!b) return false;
    b.click();
    return true;
  })()`);

  const closeModal = () => evaluate(`(() => {
    const overlay = [...document.querySelectorAll('div')].find(el => String(el.className).includes('bg-black/80'));
    if (!overlay) return false;
    overlay.click();
    return true;
  })()`);

  const logCount = () => evaluate(`document.querySelectorAll('.animate-in').length`);
  const firstLog = () => evaluate(`(document.querySelector('.animate-in') || {}).textContent || ''`);

  // Печатает команду в терминал агента и ждёт, пока в логе появится новая строка.
  const runCommand = async (command) => {
    const beforeCount = await logCount();
    const beforeText = await firstLog();
    const sent = await evaluate(`(async () => {
      const input = document.querySelector('input[placeholder^="Type @agent"]');
      if (!input) return 'no-input';
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(command)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 50));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      return 'ok';
    })()`);
    if (sent !== 'ok') throw new Error('Терминал не найден: ' + sent);
    const started = Date.now();
    while (Date.now() - started < 45000) {
      // Список логов ограничен по длине, поэтому сравниваем не количество,
      // а текст верхней строки: новая запись всегда встаёт первой.
      const text = await firstLog();
      if (text && text !== beforeText) return;
      await sleep(150);
    }
    throw new Error(`Лог не обновился после команды «${command}» (строк: ${beforeCount} -> ${await logCount()})`);
  };

  // ── Вход ───────────────────────────────────────────────────────────────
  await setViewport(1280, 720);
  await navigate(BASE);
  await waitForText('DevPulse Access');
  await evaluate(`localStorage.setItem('devpulse_auth', ${JSON.stringify(password)})`);
  await reload();
  await waitForText('Integrations');
  await freeze();
  await sleep(1500);

  // Прогреваем статистику до первого кадра: верхняя панель берёт значения
  // из последних снимков composio_stats / gitverse_stats, без них будут прочерки.
  await evaluate(`fetch('/api/gitverse/stats', { headers: { 'x-auth-password': localStorage.getItem('devpulse_auth') } }).then(r => r.status)`);
  await sleep(1200);
  await runCommand('Run Composio Sync');
  await waitForText('Repositories found', 45000);
  await sleep(1000);

  // Перезагружаем: верхняя панель должна подтянуть свежие снимки статистики,
  // иначе на кадре останутся прочерки вместо чисел.
  await reload();
  await waitForText('Integrations');
  await freeze();
  await sleep(1500);

  const addCard = (slug, title, description, file, size) =>
    manifest.push({ slug, title, description, file, width: size.width, height: size.height, usage: '' });

  // ── hero: 2560×1440 ────────────────────────────────────────────────────
  if (wanted('dashboard-hero')) {
    await setViewport(1280, 720);
    await evaluate('window.scrollTo(0, 0)');
    await sleep(400);
    const size = await capture('hero/dashboard.png', { cssW: 1280, cssH: 720 });
    addCard('dashboard-hero', 'Главный экран', 'KPI, серия дней, фокус, неделя — всё на одном экране', 'hero/dashboard.png', size);
  }

  // ── cards: 1180×940 (даунсэмпл с retina) ───────────────────────────────
  // 1440×1147 при DPR 2 = 2880×2294 устройства; scale 0.40972 даёт ровно 1180×940.
  const CARD = { cssW: 1440, cssH: 1147, dpr: 2, scale: 1180 / (1440 * 2) };

  if (wanted('dashboard')) {
    await setViewport(CARD.cssW, CARD.cssH);
    await evaluate('window.scrollTo(0, 0)');
    await sleep(500);
    const size = await capture('cards/dashboard.png', CARD);
    addCard('dashboard', 'Дашборд', 'Сводка за неделю и состояние интеграций', 'cards/dashboard.png', size);
  }

  if (wanted('agent-sync')) {
    await setViewport(CARD.cssW, CARD.cssH);
    await evaluate('window.scrollTo(0, 0)');
    await sleep(400);
    // Синхронизация уже выполнена на старте — здесь только ловим её результат.
    await waitForText('Repositories found', 45000);
    await sleep(600);
    // Прижимаем кадр к низу страницы: терминал с результатом должен быть целиком,
    // без пустого поля под ним.
    await evaluate('window.scrollTo(0, document.body.scrollHeight)');
    await sleep(400);
    const size = await capture('cards/agent-sync.png', { ...CARD, scrollTo: undefined });
    addCard('agent-sync', 'Агент в работе', 'Run Composio Sync: 4 репозитория через Composio API', 'cards/agent-sync.png', size);
  }

  if (wanted('insights-log')) {
    await setViewport(CARD.cssW, CARD.cssH);
    await evaluate('window.scrollTo(0, 0)');
    await sleep(300);
    // Второй кадр показывает другую грань: не интеграцию, а генерацию отчёта LLM.
    await runCommand('Generate Report');
    const moved = await scrollToAnchor('AI Architect Insights', 120);
    if (!moved) throw new Error('Блок AI Architect Insights не найден');
    await sleep(400);
    const size = await capture('cards/insights-log.png', { ...CARD, scrollTo: undefined });
    addCard('insights-log', 'AI-инсайты и лог', 'Рекомендации DeepSeek и терминал агента рядом', 'cards/insights-log.png', size);
  }

  if (wanted('repositories')) {
    await setViewport(CARD.cssW, CARD.cssH);
    await evaluate('window.scrollTo(0, 0)');
    await sleep(300);
    if (!(await clickNav('Repositories'))) throw new Error('Кнопка Repositories не найдена');
    await waitForText('Connected Repositories');
    await sleep(400);
    await freeze();
    const size = await capture('cards/repositories.png', { ...CARD, scrollTo: undefined });
    addCard('repositories', 'Подключённые репозитории', 'GitHub и GitVerse в одном списке', 'cards/repositories.png', size);
    await closeModal();
  }

  if (wanted('ai-rules')) {
    await evaluate('window.scrollTo(0, 0)');
    await sleep(300);
    if (!(await clickNav('AI Rules'))) throw new Error('Кнопка AI Rules не найдена');
    await waitForText('AI Rules Engine');
    await sleep(400);
    await freeze();
    const size = await capture('cards/ai-rules.png', { ...CARD, scrollTo: undefined });
    addCard('ai-rules', 'AI Rules Engine', 'Правила, по которым агент критикует и разблокирует', 'cards/ai-rules.png', size);
    await closeModal();
  }

  if (wanted('swagger')) {
    await setViewport(CARD.cssW, CARD.cssH);
    await navigate('http://127.0.0.1:8787/api/docs');
    await waitForText('DevPulse API', 45000);
    await sleep(1200);
    await freeze();

    // Раскрываем реальный эндпоинт, чтобы на кадре была схема ответа.
    const opened = await evaluate(`(() => {
      const rows = [...document.querySelectorAll('.opblock')];
      const target = rows.find(r => r.textContent.includes('/api/dashboard-data'));
      if (!target) return 'no-op';
      const control = target.querySelector('.opblock-summary-control') || target.querySelector('.opblock-summary');
      if (!control) return 'no-control';
      control.click();
      return 'ok';
    })()`);
    if (opened !== 'ok') throw new Error('Эндпоинт /api/dashboard-data не найден в Swagger: ' + opened);
    await sleep(1000);

    const framed = await evaluate(`(() => {
      const open = document.querySelector('.opblock.is-open');
      if (!open) return false;
      open.scrollIntoView({ block: 'start' });
      return true;
    })()`);
    if (!framed) throw new Error('Swagger: блок /api/dashboard-data не раскрылся');
    await sleep(700);
    const size = await capture('cards/swagger.png', { ...CARD, scrollTo: undefined });
    addCard('swagger', 'OpenAPI 3.1 / Swagger UI', 'Ручная спецификация и интерактивная документация', 'cards/swagger.png', size);
  }

  // ── mobile: 780×1688 ───────────────────────────────────────────────────
  if (wanted('mobile')) {
    await setViewport(390, 844, { mobile: true, dpr: 2 });
    await navigate(BASE);
    await waitForText('Integrations', 30000);
    await freeze();
    // Прокручиваем к карточке Focus Level: кадр должен начинаться с целого блока,
    // а не с обрезанной строки KPI.
    const moved = await scrollToAnchor('Focus Level', 12);
    if (!moved) await evaluate('window.scrollTo(0, 980)');
    await sleep(1200);
    const size = await capture('mobile/dashboard.png', { cssW: 390, cssH: 844, dpr: 2, scrollTo: undefined });
    addCard('mobile', 'Мобильная версия', 'Тот же дашборд на 390 px', 'mobile/dashboard.png', size);
  }

  // ── manifest + contact sheet ───────────────────────────────────────────
  // Частичный прогон (--only) не должен терять описания остальных кадров:
  // мёржим новые записи с уже существующим манифестом по slug.
  const manifestPath = path.join(OUT, 'manifest.json');
  let previous = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (Array.isArray(parsed.shots)) previous = parsed.shots;
  } catch { /* манифеста ещё нет */ }

  const merged = new Map(previous.map((s) => [s.slug, s]));
  for (const s of manifest) merged.set(s.slug, s);
  const order = (f) => (f.startsWith('hero/') ? 0 : f.startsWith('cards/') ? 1 : 2);
  const allShots = [...merged.values()].sort((a, b) => order(a.file) - order(b.file) || a.file.localeCompare(b.file));

  fs.writeFileSync(manifestPath, JSON.stringify({
    project: 'DevPulse',
    repo: 'https://github.com/MATUR74/business-dashboard',
    slug: 'devpulse',
    generated_at: new Date().toISOString(),
    source: 'scripts/portfolio-shots.mjs',
    base_url: BASE,
    note: 'PNG only: PDF не поддерживает WebP. Тёмный UI всегда вставлять в рамку .shot.',
    shots: allShots
  }, null, 2) + '\n');

  const cards = allShots.map((s) => `
      <figure>
        <img src="${s.file}" alt="${s.title}" />
        <figcaption><b>${s.title}</b><span>${s.width}×${s.height} · ${s.file}</span></figcaption>
      </figure>`).join('');

  fs.writeFileSync(path.join(OUT, 'index.html'), `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>DevPulse — контактный лист</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 48px 56px; background: #FAF9F7; color: #232527;
         font: 15px/1.5 Inter, system-ui, sans-serif; }
  h1 { font: 700 34px/1.2 Manrope, Inter, sans-serif; margin: 0 0 6px; }
  p.lead { color: #6E757A; margin: 0 0 36px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 28px; }
  figure { margin: 0; background: #fff; border: 1px solid #E8E2DB; border-radius: 14px; overflow: hidden; }
  figure img { display: block; width: 100%; height: auto; background: #0b0f18; }
  figcaption { display: flex; flex-direction: column; gap: 2px; padding: 14px 16px; }
  figcaption span { color: #8b9196; font: 12px/1.4 'JetBrains Mono', monospace; }
</style>
</head>
<body>
  <h1>DevPulse — скриншоты для презентации</h1>
  <p class="lead">Сгенерировано scripts/portfolio-shots.mjs · ${allShots.length} кадров · PNG</p>
  <div class="grid">${cards}
  </div>
</body>
</html>
`);

  console.log(`\nГотово: ${manifest.length} кадров в ${OUT}`);
} finally {
  if (cdp) cdp.close();
  try { execSync(`taskkill /PID ${edge.pid} /T /F`, { stdio: 'ignore' }); } catch { /* уже закрыт */ }
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch { /* временный профиль */ }
}
