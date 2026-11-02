/*
 * Инициализация/миграция D1 через API Worker-а.
 *
 * Использование:
 *   npm run db:init                                  # прод-URL по умолчанию
 *   npm run db:init -- http://127.0.0.1:8787         # локальный wrangler dev
 *
 * AUTH_PASSWORD берётся из .env.
 */
import { readFileSync, existsSync } from 'node:fs';

if (!existsSync('.env')) {
  console.error('Файл .env не найден.');
  process.exit(1);
}

const env = {};
for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (match) env[match[1]] = match[2].replace(/^["']|["']$/g, '').trim();
}

const base = (process.argv[2] || 'https://devpulse-api.cryonics-fx.workers.dev').replace(/\/+$/, '');
const password = env.AUTH_PASSWORD;

if (!password || password.startsWith('REPLACE_')) {
  console.error('AUTH_PASSWORD не задан в .env.');
  process.exit(1);
}

try {
  const res = await fetch(`${base}/api/init-db`, { headers: { 'x-auth-password': password } });
  const body = await res.text();
  console.log(`HTTP ${res.status}`);
  console.log(body);
  if (!res.ok) process.exit(1);
} catch (error) {
  console.error('Ошибка запроса:', error.message);
  process.exit(1);
}
