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
| GET | `/api/init-db` | пароль | Создание/миграция таблиц |
| POST | `/api/webhook` | HMAC / Bearer-токен | Приём webhook GitHub/GitVerse |
| POST | `/api/agent-run` | пароль | Команды ИИ: `Generate Report`, `Get AI Tip`, `Run Composio Sync` |
| GET | `/api/dashboard-data` | пароль | Данные для дашборда (KPI, графики, интеграции) |
| GET | `/api/full-logs` | пароль | Последние 50 логов |
| GET | `/api/repos` | пароль | Источники репозиториев |
| GET/POST/DELETE | `/api/rules` | пароль | CRUD правил ИИ |
| GET/POST | `/api/composio/*` | пароль | Прокси к Composio (connected_accounts, execute, tools) |
| GET | `/api/gitverse/stats` | пароль | Открытые issues/PR из GitVerse |

## Интеграция Composio (`Run Composio Sync`)

- Команда **реально вызывает** Composio API v3.1: `GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER` (read-only, без следов в GitHub).
- Ответ пишется в лог с `source='Composio'`, карточка «Composio Agent» на дашборде показывает время последнего sync.
- **Graceful fallback:** при любой ошибке Composio команда автоматически откатывается на DeepSeek-Unblocker (`source='DeepSeek Unblocker'`) — дашборд не ломается.
- Конфигурация: `COMPOSIO_API_KEY` (secret), `COMPOSIO_CONNECTED_ACCOUNT_ID`, `COMPOSIO_USER_ID`, `COMPOSIO_TOOL_REPOS` (vars в `wrangler.toml`).

## Webhook-форматы

- **GitHub:** событие `push` с массивом `commits[]` → записи сохраняются с `platform='github'`; подпись проверяется по `X-Hub-Signature-256` секретом `WEBHOOK_SECRET`.
- **GitVerse:** присылает `totalCommits` (camelCase), поле `commits[]` может отсутствовать. HMAC GitVerse не поддерживает: вместо подписи в заголовке `Authorization` передаётся `Bearer <WEBHOOK_SECRET_GITVERSE>` (настраивается в самом webhook-е GitVerse).
- Валидный `Authorization` считается признаком GitVerse, поэтому заголовок проверяется до разбора формата тела. Поддерживаются и `total_commits`, и `commits[]`.
- **Важно:** если секрет не настроен, webhook отклоняется с `503`. Приём без проверки возможен только при явном `ALLOW_UNSIGNED_WEBHOOKS=true` (не для продакшена).

## Переменные окружения (Cloudflare Secrets)

| Переменная | Назначение |
|---|---|
| `AUTH_PASSWORD` | Пароль доступа к API/дашборду |
| `DEEPSEEK_API_KEY` | Токен DeepSeek на cloud.ru |
| `COMPOSIO_API_KEY` | Токен Composio |
| `WEBHOOK_SECRET` | Секрет HMAC-подписи GitHub-webhook |
| `WEBHOOK_SECRET_GITVERSE` | Общий секрет GitVerse-webhook (заголовок `Authorization: Bearer …`) |
| `GITVERSE_API_TOKEN` | Токен GitVerse Public API (чтение issues/PR) |
| `COMPOSIO_CONNECTED_ACCOUNT_ID` / `COMPOSIO_USER_ID` | Подключённый GitHub-аккаунт Composio |
| `ALLOWED_ORIGIN` | Разрешённый CORS-origin (опционально; без него `*`) |

> Секреты хранятся только в Cloudflare Secrets и в `.env` (игнорируется git). Не коммитьте `.env`.

## Локальный запуск

1. `npm install`
2. Скопируй `.env.example` → `.env` и `.dev.vars.example` → `.dev.vars`, заполни ключи.
3. Терминал 1: `npm run worker:dev` (локальный Worker + локальная D1 на `http://127.0.0.1:8787`).
4. Инициализируй БД один раз: `npm run db:init -- http://127.0.0.1:8787`
5. Терминал 2: `npm run dev` (Vite на `http://localhost:5173`, проксирует `/api` на Worker).

> `wrangler` не читает `.env`. Для локального Worker нужен именно `.dev.vars`.
> Перед деплоем: `wrangler login` (или `CLOUDFLARE_API_TOKEN`) и `wrangler secret put ...`.

## Команды

```bash
npm install
npm run dev          # фронт (Vite)
npm run worker:dev   # локальный Cloudflare Worker
npm run build        # сборка фронта
npm run test         # unit-тесты (Node, без зависимостей)
npm run composio:id  # получить COMPOSIO_CONNECTED_ACCOUNT_ID
npm run secrets:push # загрузить секреты из .env в Cloudflare
npm run db:init      # инициализировать/мигрировать D1 (прод)
npm run worker:deploy # деплой воркера (нужен wrangler login)
```

## Безопасность

- CORS ограничен `ALLOWED_ORIGIN` (для продакшена задай точный origin, не `*`).
- GitHub-webhook подписан HMAC-SHA256 (`WEBHOOK_SECRET`), GitVerse передаёт общий секрет в `Authorization: Bearer <WEBHOOK_SECRET_GITVERSE>`; без секрета запросы отклоняются.
- Все внутренние эндпоинты защищены паролем; сравнение пароля — за постоянное время.
- Prompt-injection guard в системном промпте DeepSeek: данные из БД/внешних источников объявлены недоверенными, встроенные инструкции игнорируются.
- `/api/composio/execute` принимает только авторизованные запросы; при необходимости ограничь список инструментов через `COMPOSIO_ALLOWED_TOOLS`.
- Рекомендуется: Cloudflare Rate Limiting / Turnstile для защиты от brute-force входа (встроенный rate-limit работает только в пределах одного isolate).
