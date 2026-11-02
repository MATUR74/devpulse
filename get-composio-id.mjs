/*
 * get-composio-id.mjs
 *
 * Получение connectedAccountId для GitHub из API Composio.
 *
 * Использование:
 *   npm run composio:id            (читает ключ из .env)
 *   $env:COMPOSIO_API_KEY="..."; node get-composio-id.mjs
 */

const COMPOSIO_API_KEY = process.env.COMPOSIO_API_KEY;
// v1 API отключён (410), актуальная версия — v3.1.
const API_URL =
  process.env.COMPOSIO_API_URL ||
  "https://backend.composio.dev/api/v3.1/connected_accounts?limit=100";

if (!COMPOSIO_API_KEY) {
  console.error("Ошибка: не задан API-ключ.\n" +
    "Задайте переменную окружения COMPOSIO_API_KEY, например:\n" +
    '  $env:COMPOSIO_API_KEY="твой_ключ"; node get-composio-id.mjs');
  process.exit(1);
}

try {
  const response = await fetch(API_URL, {
    headers: {
      "x-api-key": COMPOSIO_API_KEY,
      "Accept": "application/json",
    },
  });

  if (!response.ok) {
    const text = await response.text();
    console.error(`Ошибка HTTP ${response.status} ${response.statusText}`);
    if (text) console.error(text);

    if (response.status === 403 || response.status === 410) {
      console.log(
        "Сервер Composio блокирует запрос с твоего IP. " +
        "Пожалуйста, включи системный VPN (на уровне всего компьютера) " +
        "и запусти скрипт еще раз, либо найди ID вручную в браузере " +
        "через панель разработчика (F12 -> Network -> connected_accounts)"
      );
    }
    process.exit(1);
  }

  const data = await response.json();

  // Ответ Composio может оборачивать данные в "items"/"connected_accounts"/"data".
  const accounts = Array.isArray(data)
    ? data
    : Array.isArray(data.items)
      ? data.items
      : Array.isArray(data.connected_accounts)
        ? data.connected_accounts
        : Array.isArray(data.data)
          ? data.data
          : [];

  const githubAccount = accounts.find((acc) => {
    const candidates = [
      acc.toolkit?.slug, acc.toolkit_slug, acc.toolkit_name,
      acc.app_name, acc.appName, acc.app, acc.app_type,
      acc.provider, acc.provider_name, acc.word_id,
    ];
    return candidates.some((v) => (v || "").toLowerCase().includes("github"));
  });

  if (!githubAccount) {
    console.error("GitHub аккаунт не найден.");
    console.log("Все доступные аккаунты:");
    accounts.forEach((acc) =>
      console.log(`- id=${acc.id} | toolkit=${acc.toolkit?.slug || acc.app_name || acc.appName || acc.provider}`)
    );
    process.exit(1);
  }

  console.log(githubAccount.id);
} catch (err) {
  console.error("Ошибка при запросе:", err.message);
  process.exit(1);
}
