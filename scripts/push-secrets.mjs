/*
 * Загружает секреты из .env в Cloudflare Workers Secrets.
 *
 * Использование:
 *   npm run secrets:push
 *
 * Требуется авторизация wrangler (`wrangler login` или CLOUDFLARE_API_TOKEN).
 * Значения передаются в stdin, а не в аргументах командной строки.
 */
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const ENV_FILE = '.env';
const SECRET_KEYS = [
  'AUTH_PASSWORD',
  'DEEPSEEK_API_KEY',
  'COMPOSIO_API_KEY',
  'COMPOSIO_CONNECTED_ACCOUNT_ID',
  'COMPOSIO_USER_ID',
  'GITVERSE_API_TOKEN',
  'WEBHOOK_SECRET',
  'WEBHOOK_SECRET_GITVERSE',
];

if (!existsSync(ENV_FILE)) {
  console.error(`Файл ${ENV_FILE} не найден. Скопируй .env.example -> .env и заполни значения.`);
  process.exit(1);
}

const env = {};
for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (match) env[match[1]] = match[2].replace(/^["']|["']$/g, '').trim();
}

let pushed = 0;
let skipped = 0;
let failed = 0;

for (const key of SECRET_KEYS) {
  const value = env[key];
  if (!value || value.startsWith('REPLACE_')) {
    console.warn(`- ${key}: пропущено (нет значения в .env)`);
    skipped++;
    continue;
  }
  const result = spawnSync('npx', ['wrangler', 'secret', 'put', key], {
    input: `${value}\n`,
    stdio: ['pipe', 'inherit', 'inherit'],
    shell: true,
  });
  if (result.status === 0) {
    console.log(`- ${key}: загружено`);
    pushed++;
  } else {
    console.error(`- ${key}: ОШИБКА (wrangler вернул код ${result.status})`);
    failed++;
  }
}

console.log(`\nИтого: загружено ${pushed}, пропущено ${skipped}, ошибок ${failed}.`);
if (failed > 0) process.exit(1);
