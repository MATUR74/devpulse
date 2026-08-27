# DevPulse — Agentic Dashboard

AI-Ассистент руководителя для мониторинга продуктивности разработки в реальном времени. Собирает данные из систем контроля версий (GitHub, GitVerse), анализирует их через нейросеть (DeepSeek на Cloud.ru) и управляет интеграциями через ИИ-агента (Composio).

> **Статус:** приватная разработка. Публичный деплой фронтенда отложен до готовности (см. Roadmap).

## Стек

- **Frontend:** React (Vite) + Tailwind CSS + Recharts + Lucide
- **Backend:** Cloudflare Workers (Edge)
- **БД:** Cloudflare D1 (SQLite)
- **Интеграции:** GitHub, GitVerse (webhooks)
- **AI:** DeepSeek API (через cloud.ru), Composio API

## Архитектура

```
[ React Dashboard (браузер) ]
        │  REST API  (заголовок x-auth-password)
        ▼
[ Cloudflare Worker — роутер-таблица (worker/index.mjs) ]
        ├── Cloudflare D1 (activity_logs, ai_rules)
        ├── DeepSeek API (отчёты, советы, разблокировка)
        └── Composio API (оригинальные sync; сейчас — метка DeepSeek)
              ▲ webhooks (GitHub / GitVerse)
[ Системы контроля версий ]
```

Worker построен на **роутер-таблице**: каждый эндпоинт — отдельная функция-обработчик, маршрут задаётся строкой в массиве `routes`.

## API (маршруты)

| Метод | Путь | Auth | Назначение |
|---|---|---|---|
| GET | `/api/init-db` | публичный | Создание таблиц |
| POST | `/api/webhook` | публичный | Приём webhook GitHub/GitVerse |
| POST | `/api/agent-run` | пароль | Команды ИИ: `Generate Report`, `Get AI Tip`, `Run Composio Sync` |
| GET | `/api/dashboard-data` | пароль | Данные для дашборда (KPI, графики, интеграции) |
| GET | `/api/full-logs` | пароль | Последние 50 логов |
| GET | `/api/repos` | пароль | Источники репозиториев |
| GET/POST/DELETE | `/api/rules` | пароль | CRUD правил ИИ |
| GET | `/api/composio/connected_accounts` | публичный | Прокси к Composio (обход геоблокировки) |
| POST | `/api/composio/execute` | публичный | Прокси к Composio execute |
| GET | `/api/composio/tools` | публичный | Прокси к каталогу тулов Composio |

## Интеграция Composio (`Run Composio Sync`)

- Команда **реально вызывает** Composio API v3.1: `GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER` (read-only, без следов в GitHub).
- Ответ пишется в лог с `source='Composio'`, карточка «Composio Agent» на дашборде показывает время последнего sync.
- **Graceful fallback:** при любой ошибке Composio команда автоматически откатывается на DeepSeek-Unblocker (`source='DeepSeek Unblocker'`) — дашборд не ломается.
- Конфигурация: `COMPOSIO_API_KEY` (secret), `COMPOSIO_CONNECTED_ACCOUNT_ID`, `COMPOSIO_USER_ID`, `COMPOSIO_TOOL_REPOS` (vars в `wrangler.toml`).

## Webhook-форматы

- **GitHub:** поле `commits[]` → записывается с `source='GitHub'`.
- **GitVerse:** поле `totalCommits` (без `commits`) → записывается с `source='GitVerse'`.
- Подпись верифицируется по `X-Hub-Signature-256`, если задан `WEBHOOK_SECRET`.

## Переменные окружения (Cloudflare Secrets)

| Переменная | Назначение |
|---|---|
| `AUTH_PASSWORD` | Пароль доступа к API/дашборду |
| `DEEPSEEK_API_KEY` | Токен DeepSeek на cloud.ru |
| `COMPOSIO_API_KEY` | Токен Composio |
| `WEBHOOK_SECRET` | Секрет для HMAC-подписи webhook (опционально) |
| `ALLOWED_ORIGIN` | Разрешённый CORS-origin (опционально; без него `*`) |

> Секреты хранятся только в Cloudflare Secrets и в `.env` (игнорируется git). Не коммитьте `.env`.

## Команды

```bash
npm install
npm run dev       # фронт (Vite)
npm run build     # сборка фронта
npm run test      # unit-тесты (Node, без зависимостей)
wrangler deploy   # деплой воркера
```

## Безопасность

- CORS ограничен `ALLOWED_ORIGIN`.
- Webhook подписан HMAC-SHA256 при настроенном `WEBHOOK_SECRET`.
- Все внутренние эндпоинты защищены паролем (kill-switch).
- Рекомендуется: Cloudflare Rate Limiting / Turnstile для защиты от brute-force входа.
