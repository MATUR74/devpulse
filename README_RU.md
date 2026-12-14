[English](README.md) | **Русский**

# DevPulse — Agentic Dashboard

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)
![Cloudflare D1](https://img.shields.io/badge/D1-SQLite-003B57?logo=sqlite&logoColor=white)
![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI-3.1-85EA2D?logo=swagger&logoColor=black)

[![CI](https://github.com/MATUR74/devpulse/actions/workflows/ci.yml/badge.svg)](https://github.com/MATUR74/devpulse/actions/workflows/ci.yml)

AI-Ассистент руководителя для мониторинга продуктивности разработки в реальном времени. Собирает данные из систем контроля версий (GitHub, GitVerse), анализирует их через нейросеть (DeepSeek на Cloud.ru) и управляет интеграциями через ИИ-агента (Composio).

> **Статус:** API развёрнут и работает — [Swagger UI](https://devpulse-api.cryonics-fx.workers.dev/api/docs). Если сеть не пускает на `workers.dev`, тот же экран есть в разделе [Скриншоты](#скриншоты). Фронтенд запускается локально за две минуты: `npm install && npm run dev` (см. Локальный запуск).

## Скриншоты

**Главный экран.** KPI, серия дней, уровень фокуса, активность за неделю, интеграции и AI-инсайты — данные обновляются каждые 5 секунд.

<img src="docs/screenshots/dashboard.png" alt="Главный экран DevPulse" width="100%" />

**Агент в работе.** Команда `Run Composio Sync` идёт через Composio API и выводит все подключённые репозитории прямо в терминал дашборда.

<img src="docs/screenshots/agent-sync.png" alt="Агент Composio синхронизирует репозитории" width="100%" />

**Подключённые репозитории.** Источники коммитов из GitHub и GitVerse, сгруппированные по платформе.

<img src="docs/screenshots/repositories.png" alt="Подключённые репозитории" width="100%" />

**AI Rules Engine.** Правила, по которым агент критикует, подсказывает и разблокирует задачи.

<img src="docs/screenshots/ai-rules.png" alt="AI Rules Engine" width="100%" />

**Swagger UI.** Все маршруты API с описанием схем и авторизацией через `x-auth-password`.

<img src="docs/screenshots/api-docs.png" alt="Swagger UI DevPulse API" width="100%" />

**Экран входа.** Доступ по паролю дашборда, без публичной регистрации.

<img src="docs/screenshots/login.png" alt="Экран входа" width="100%" />

**Мобильная версия.** Тот же дашборд под ширину 390 px: карточки перестраиваются в одну колонку, лог становится читаемым терминалом.

<p align="center">
  <img src="docs/screenshots/mobile-app.png" alt="Мобильная версия дашборда" width="320" />
</p>

<details>
<summary>Полные версии экранов (дашборд целиком и мобильная страница)</summary>

<p align="center">
  <img src="docs/screenshots/dashboard-full.png" alt="Полный дашборд DevPulse" width="100%" />
  <br />
  <img src="docs/screenshots/mobile-full.png" alt="Мобильная версия целиком" width="320" />
</p>

</details>

## Стек

- **Frontend:** React (Vite) + Tailwind CSS + Recharts + Lucide
- **Backend:** Cloudflare Workers (Edge)
- **БД:** Cloudflare D1 (SQLite)
- **Интеграции:** GitHub, GitVerse (webhooks)
- **AI:** DeepSeek API (через cloud.ru), Composio API

## Российская инфраструктура

LLM работает на **Cloud.ru Foundation Models** (DeepSeek-V4-Flash) — российский провайдер, данные в РФ. Остальной стек переносим: маршрутизация и `fetch` вынесены в обработчики, D1 — обычный SQL (→ Managed PostgreSQL), секреты уже заданы через плейсхолдеры в `.env.example` (→ Yandex KMS), фронтенд статический.

Статус: **спроектировано, не развёрнуто** — на российском провайдере работает только LLM-слой. Таблица замен и заметки по 152-ФЗ: [`docs/ru-substitution.md`](https://github.com/MATUR74/ai-agent-infrastructure/blob/master/docs/ru-substitution.md).

## Архитектура

```
[ React Dashboard (браузер) ]
        │  REST API  (заголовок x-auth-password)
        ▼
[ Cloudflare Worker — роутер-таблица (worker/index.mjs) ]
        ├── Cloudflare D1 (activity_logs, ai_rules)
        ├── DeepSeek API (отчёты, советы, разблокировка)
        └── Composio API (репозитории, issues/PR GitHub)
              ▲ webhooks (GitHub / GitVerse)
[ Системы контроля версий ]
```

Worker построен на **роутер-таблице**: каждый эндпоинт — отдельная функция-обработчик, маршрут задаётся строкой в массиве `routes`.

## API (маршруты)

| Метод | Путь | Auth | Назначение |
|---|---|---|---|
| GET | `/api/docs` | публичный | Swagger UI (интерактивная документация) |
| GET | `/api/openapi.json` | публичный | OpenAPI 3.1 спецификация |
| GET | `/api/init-db` | пароль | Создание/миграция таблиц |
| POST | `/api/webhook` | HMAC / Bearer-токен | Приём webhook GitHub/GitVerse |
| POST | `/api/agent-run` | пароль | Команды ИИ: `Generate Report`, `Get AI Tip`, `Run Composio Sync` |
| GET | `/api/dashboard-data` | пароль | Данные для дашборда (KPI, графики, интеграции) |
| GET | `/api/full-logs` | пароль | Последние 50 логов |
| GET | `/api/repos` | пароль | Источники репозиториев |
| GET/POST/DELETE | `/api/rules` | пароль | CRUD правил ИИ |
| GET/POST | `/api/composio/*` | пароль | Прокси к Composio (connected_accounts, execute, tools) |
| GET | `/api/gitverse/stats` | пароль | Открытые issues/PR из GitVerse |

## Документация API (Swagger UI)

Спецификация написана вручную и лежит в `worker/openapi.mjs` — она же отдаётся воркером:

- **Swagger UI:** [devpulse-api.cryonics-fx.workers.dev/api/docs](https://devpulse-api.cryonics-fx.workers.dev/api/docs)
- **OpenAPI 3.1 JSON:** [`/api/openapi.json`](https://devpulse-api.cryonics-fx.workers.dev/api/openapi.json)
- Авторизация в UI — кнопка **Authorize** + заголовок `x-auth-password`.

Пример запроса и структура ответа (значения — с локального демо-стенда):

```bash
curl -s https://devpulse-api.cryonics-fx.workers.dev/api/dashboard-data \
  -H "x-auth-password: $AUTH_PASSWORD" | jq '{kpi, weeklyTotal, gitverseToday}'
```

```json
{
  "kpi": { "commits": 28, "streak": 7, "focusEnergy": 84, "aiScore": 100 },
  "weeklyTotal": 28,
  "gitverseToday": 2
}
```

## Интеграция Composio (`Run Composio Sync`)

- Команда **реально вызывает** Composio API v3.1: `GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER` (read-only, без следов в GitHub).
- Ответ пишется в лог с `source='Composio'`, карточка «Composio Agent» на дашборде показывает время последнего sync.
- **Graceful fallback:** при любой ошибке Composio команда автоматически откатывается на DeepSeek-Unblocker (`source='DeepSeek Unblocker'`) — дашборд не ломается.
- Конфигурация: `COMPOSIO_API_KEY`, `COMPOSIO_CONNECTED_ACCOUNT_ID`, `COMPOSIO_USER_ID` (Cloudflare Secrets), `COMPOSIO_TOOL_REPOS` (var в `wrangler.toml`).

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

## Тесты

23 теста; CI запускает их на каждый пуш.

```bash
npm test        # node --test — юнит-тесты Worker, без сети и без аккаунта Cloudflare
npm run lint    # eslint
```

Тесты вызывают Worker напрямую с мок-биндингом D1 и проверяют:

- таблицу маршрутов и обработку `HEAD` (на `HEAD` тело не возвращается);
- валидность OpenAPI-документа и покрытие им опубликованных маршрутов;
- `verifyWebhookSignature` — валидная подпись, неверная, отсутствие секрета, префикс `sha256=`;
- сравнение за постоянное время (`timingSafeEqual`);
- диспетчеризацию вебхуков GitHub и GitVerse, включая `401` при неверном секрете
  и `503`, когда секрет не настроен;
- CRUD правил.

Не покрыто: живая D1 и реальная интеграция с Composio — они проверяются на preview-деплое.

## Безопасность

- CORS ограничен `ALLOWED_ORIGIN` (для продакшена задай точный origin, не `*`).
- GitHub-webhook подписан HMAC-SHA256 (`WEBHOOK_SECRET`), GitVerse передаёт общий секрет в `Authorization: Bearer <WEBHOOK_SECRET_GITVERSE>`; без секрета запросы отклоняются.
- Все внутренние эндпоинты защищены паролем; сравнение пароля — за постоянное время.
- Prompt-injection guard в системном промпте DeepSeek: данные из БД/внешних источников объявлены недоверенными, встроенные инструкции игнорируются.
- `/api/composio/execute` принимает только авторизованные запросы; при необходимости ограничь список инструментов через `COMPOSIO_ALLOWED_TOOLS`.
- Рекомендуется: Cloudflare Rate Limiting / Turnstile для защиты от brute-force входа (встроенный rate-limit работает только в пределах одного isolate).

## Лицензия

MIT — см. [LICENSE](LICENSE).
