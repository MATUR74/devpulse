// Скриншоты приложения для портфолио.
// Запускает Edge в headless-режиме, логинится локальным паролем из .env
// и сохраняет PNG в screenshots/ с ретина-качеством.
//
//   node scripts/screenshots.mjs
//
// Прод не затрагивается: работает только с локальным dev-сервером.

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const BASE = 'http://localhost:5173/';
const OUT = path.resolve('screenshots');

function readEnv(file = '.env') {
  if (!fs.existsSync(file)) throw new Error(`Файл ${file} не найден`);
  const result = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) result[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return result;
}

const password = readEnv().AUTH_PASSWORD;
if (!password) throw new Error('AUTH_PASSWORD не найден в .env');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devpulse-shots-'));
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

fs.mkdirSync(OUT, { recursive: true });

let cdp;
try {
  const target = await findTarget();
  cdp = await connect(target.webSocketDebuggerUrl);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const evaluate = async (expression) => {
    const res = await cdp.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result?.value;
  };

  const setViewport = (width, height, { mobile = false, dpr = 2 } = {}) => cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: dpr, mobile
  });

  const waitForText = async (text, timeout = 25000) => {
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

  const capture = async (file, { fullPage = true } = {}) => {
    const params = { format: 'png', captureBeyondViewport: fullPage };
    if (fullPage) {
      const metrics = await cdp.send('Page.getLayoutMetrics');
      const size = metrics.cssContentSize;
      params.clip = { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 };
    }
    const { data } = await cdp.send('Page.captureScreenshot', params);
    const target = path.join(OUT, file);
    fs.writeFileSync(target, Buffer.from(data, 'base64'));
    const size = params.clip
      ? { width: params.clip.width, height: params.clip.height }
      : await cdp.send('Page.getLayoutMetrics').then((m) => {
        const vp = m.cssLayoutViewport || m.layoutViewport || {};
        return { width: vp.clientWidth || vp.width, height: vp.clientHeight || vp.height };
      });
    console.log(`✓ ${file}  ${Math.round(size.width)}×${Math.round(size.height)} css`);
  };

  const clickButton = (label) => evaluate(`
    (() => {
      const b = [...document.querySelectorAll('nav button')].find(el => el.textContent.trim() === ${JSON.stringify(label)});
      if (!b) return false;
      b.click();
      return true;
    })()
  `);

  const closeModal = () => evaluate(`
    (() => {
      const overlay = [...document.querySelectorAll('div')].find(el => String(el.className).includes('bg-black/80'));
      if (!overlay) return false;
      overlay.click();
      return true;
    })()
  `);

  // 1. Экран входа — до авторизации
  await setViewport(1440, 900);
  await navigate(BASE);
  await waitForText('DevPulse Access');
  await capture('01-login.png', { fullPage: false });

  // 2. Авторизация тем же паролем, что и в приложении
  await evaluate(`localStorage.setItem('devpulse_auth', ${JSON.stringify(password)})`);
  await reload();
  await waitForText('Integrations');
  await sleep(1200); // даём догрузиться KPI/графикам

  // 3. Дашборд, полная страница
  await capture('02-dashboard-desktop.png');

  // 3b. Первый экран — чистый кадр для обложки
  await setViewport(1440, 1000);
  await reload();
  await waitForText('Integrations');
  await sleep(1000);
  await capture('02b-dashboard-hero.png', { fullPage: false });
  await setViewport(1440, 900);

  // 4. Модалка подключённых репозиториев
  if (!(await clickButton('Repositories'))) throw new Error('Кнопка Repositories не найдена');
  await waitForText('Connected Repositories');
  await sleep(400);
  await capture('03-repositories.png', { fullPage: false });
  await closeModal();

  // 5. Модалка AI Rules
  if (!(await clickButton('AI Rules'))) throw new Error('Кнопка AI Rules не найдена');
  await waitForText('AI Rules Engine');
  await sleep(400);
  await capture('04-ai-rules.png', { fullPage: false });
  await closeModal();

  // 6. Мобильная версия дашборда
  await setViewport(390, 844, { mobile: true, dpr: 3 });
  await reload();
  await waitForText('Integrations');
  await sleep(1200);
  await capture('05-dashboard-mobile.png');

  // 7. Широкий кадр для обложки
  await setViewport(1920, 1080, { dpr: 1.5 });
  await reload();
  await waitForText('Integrations');
  await sleep(1200);
  await capture('06-dashboard-wide.png');

  // 8. Swagger UI (OpenAPI) — отдельный хост воркера
  await setViewport(1440, 1000);
  await navigate('http://127.0.0.1:8787/api/docs');
  await waitForText('Данные дашборда', 40000);
  await sleep(1200);
  await capture('07-api-docs.png', { fullPage: false });
  await capture('08-api-docs-full.png');

  console.log(`\nГотово. Файлы в ${OUT}`);
} finally {
  if (cdp) cdp.close();
  try {
    execSync(`taskkill /PID ${edge.pid} /T /F`, { stdio: 'ignore' });
  } catch { /* процесс уже закрыт */ }
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch { /* временный профиль */ }
}
