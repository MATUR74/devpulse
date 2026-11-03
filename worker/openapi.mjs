// OpenAPI 3.1 спецификация DevPulse API.
// Отдаётся воркером по /api/openapi.json и используется Swagger UI на /api/docs.

const logEntry = {
  type: 'object',
  properties: {
    id: { type: 'integer', example: 124 },
    source: { type: 'string', example: 'MATUR74/business-dashboard' },
    text: { type: 'string', example: 'feat: GitVerse webhook authorization token' },
    time: { type: 'string', example: '09:14' },
    branch: { type: 'string', example: 'master' },
    type: { type: 'string', enum: ['code', 'agent', 'composio_stats', 'gitverse_stats'] },
    platform: { type: 'string', enum: ['github', 'gitverse'] },
    created_at: { type: 'string', example: '2026-11-03 09:14:02' }
  }
};

const errorResponse = {
  description: 'Ошибка запроса',
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          error: { type: 'string', example: 'Invalid webhook signature' }
        }
      }
    }
  }
};

export const openapiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'DevPulse API',
    version: '1.0.0',
    description:
      'API дашборда разработки: агрегаты активности, AI-агент (DeepSeek), интеграция Composio, ' +
      'статистика GitVerse и приём webhook-ов GitHub/GitVerse.\n\n' +
      '**Авторизация:** все внутренние маршруты требуют заголовок `x-auth-password`. ' +
      'Нажмите **Authorize** и вставьте пароль дашборда.'
  },
  servers: [
    { url: '/', description: 'Текущий хост' },
    { url: 'https://devpulse-api.cryonics-fx.workers.dev', description: 'Production' }
  ],
  tags: [
    { name: 'Dashboard', description: 'Данные для панели управления' },
    { name: 'AI Agent', description: 'Команды AI-агента' },
    { name: 'Repositories', description: 'Источники репозиториев' },
    { name: 'Rules', description: 'Правила AI-коуча' },
    { name: 'Composio', description: 'Прокси к Composio API v3.1' },
    { name: 'GitVerse', description: 'Статистика GitVerse' },
    { name: 'Webhooks', description: 'Приём событий GitHub/GitVerse' },
    { name: 'System', description: 'Служебные маршруты' }
  ],
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'x-auth-password',
        description: 'Пароль дашборда (`AUTH_PASSWORD`)'
      }
    },
    schemas: {
      LogEntry: logEntry,
      Error: {
        type: 'object',
        properties: { error: { type: 'string' } }
      },
      DashboardData: {
        type: 'object',
        properties: {
          liveActivity: { type: 'array', items: { $ref: '#/components/schemas/LogEntry' } },
          kpi: {
            type: 'object',
            properties: {
              commits: { type: 'integer', example: 29 },
              streak: { type: 'integer', example: 7 },
              focusEnergy: { type: 'integer', example: 87 },
              aiScore: { type: 'integer', example: 100 }
            }
          },
          githubActivity: {
            type: 'object',
            properties: {
              openIssues: { type: ['integer', 'null'], example: 4 },
              openPrs: { type: ['integer', 'null'], example: 2 },
              lastSync: { type: ['string', 'null'] }
            }
          },
          gitverseActivity: {
            type: 'object',
            properties: {
              openIssues: { type: ['integer', 'null'], example: 2 },
              openPrs: { type: ['integer', 'null'], example: 1 },
              lastSync: { type: ['string', 'null'] }
            }
          },
          gitverseToday: { type: 'integer', example: 2 },
          weeklyActivity: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                day: { type: 'string', example: 'Mon' },
                value: { type: 'integer', description: 'Высота столбца, 0–100', example: 100 }
              }
            }
          },
          weeklyTotal: { type: 'integer', example: 28 },
          integrations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', example: 'GitHub' },
                status: { type: 'string', enum: ['active', 'idle', 'agent'] },
                lastSync: { type: 'string', example: 'Live' }
              }
            }
          },
          aiInsights: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: { type: 'string', enum: ['success', 'warning'] },
                text: { type: 'string' },
                action: { type: 'string', example: 'Generate Report' }
              }
            }
          }
        }
      }
    }
  },
  security: [{ ApiKeyAuth: [] }],
  paths: {
    '/api/dashboard-data': {
      get: {
        tags: ['Dashboard'],
        summary: 'Данные дашборда',
        description: 'KPI, недельная активность, интеграции и AI-инсайты. Используется фронтендом каждые 5 секунд.',
        responses: {
          200: {
            description: 'Агрегированные данные',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/DashboardData' } } }
          },
          401: errorResponse
        }
      }
    },
    '/api/full-logs': {
      get: {
        tags: ['Dashboard'],
        summary: 'Последние 50 записей лога',
        responses: {
          200: {
            description: 'Список записей',
            content: {
              'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/LogEntry' } } }
            }
          },
          401: errorResponse
        }
      }
    },
    '/api/agent-run': {
      post: {
        tags: ['AI Agent'],
        summary: 'Выполнить команду AI-агента',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['command'],
                properties: {
                  command: {
                    type: 'string',
                    enum: ['Generate Report', 'Get AI Tip', 'Run Composio Sync'],
                    example: 'Run Composio Sync'
                  }
                }
              }
            }
          }
        },
        responses: {
          200: {
            description: 'Ответ агента',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    message: { type: 'string' },
                    source: { type: 'string', enum: ['Composio', 'DeepSeek', 'DeepSeek Unblocker'] }
                  }
                }
              }
            }
          },
          400: errorResponse,
          401: errorResponse
        }
      }
    },
    '/api/repos': {
      get: {
        tags: ['Repositories'],
        summary: 'Подключённые репозитории',
        description: 'Уникальные источники коммитов за последние 30 дней.',
        responses: {
          200: {
            description: 'Список репозиториев',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      source: { type: 'string', example: 'MATUR74/DevPulse' },
                      platform: { type: 'string', enum: ['github', 'gitverse'] }
                    }
                  }
                }
              }
            }
          },
          401: errorResponse
        }
      }
    },
    '/api/rules': {
      get: {
        tags: ['Rules'],
        summary: 'Список правил',
        responses: {
          200: {
            description: 'Правила AI-коуча',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'integer', example: 3 },
                      rule_text: { type: 'string', example: 'Ругай меня, если нет коммитов 24 часа' }
                    }
                  }
                }
              }
            }
          },
          401: errorResponse
        }
      },
      post: {
        tags: ['Rules'],
        summary: 'Добавить правило',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['ruleText'],
                properties: { ruleText: { type: 'string', maxLength: 1000 } }
              }
            }
          }
        },
        responses: {
          200: {
            description: 'Правило сохранено',
            content: {
              'application/json': {
                schema: { type: 'object', properties: { success: { type: 'boolean' }, message: { type: 'string' } } }
              }
            }
          },
          400: errorResponse,
          401: errorResponse
        }
      },
      delete: {
        tags: ['Rules'],
        summary: 'Удалить правило',
        parameters: [
          { name: 'id', in: 'query', required: true, schema: { type: 'integer', minimum: 1 } }
        ],
        responses: {
          200: { description: 'Правило удалено' },
          400: errorResponse,
          401: errorResponse
        }
      }
    },
    '/api/composio/connected_accounts': {
      get: {
        tags: ['Composio'],
        summary: 'Подключённые аккаунты Composio',
        responses: { 200: { description: 'Ответ Composio API' }, 401: errorResponse }
      }
    },
    '/api/composio/tools': {
      get: {
        tags: ['Composio'],
        summary: 'Каталог инструментов Composio',
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Поиск по названию' },
          { name: 'toolkit_slug', in: 'query', schema: { type: 'string' }, description: 'Например, github' }
        ],
        responses: { 200: { description: 'Ответ Composio API' }, 401: errorResponse }
      }
    },
    '/api/composio/execute': {
      post: {
        tags: ['Composio'],
        summary: 'Выполнить инструмент Composio',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['toolSlug', 'connectedAccountId'],
                properties: {
                  toolSlug: { type: 'string', example: 'GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER' },
                  connectedAccountId: { type: 'string', example: 'ca_xxxxxxxxxxxx' },
                  arguments: { type: 'object', additionalProperties: true },
                  version: { type: 'string', default: 'latest' },
                  userId: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Результат выполнения инструмента' },
          400: errorResponse,
          401: errorResponse,
          403: errorResponse
        }
      }
    },
    '/api/gitverse/stats': {
      get: {
        tags: ['GitVerse'],
        summary: 'Открытые issues/PR в GitVerse',
        description: 'Запрашивает GitVerse Public API и сохраняет снимок статистики в D1.',
        responses: {
          200: {
            description: 'Статистика репозитория',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    repo: { type: 'string', example: 'MATUR74/DevPulse' },
                    openIssues: { type: ['integer', 'null'], example: 2 },
                    openPrs: { type: ['integer', 'null'], example: 1 }
                  }
                }
              }
            }
          },
          401: errorResponse,
          502: errorResponse
        }
      }
    },
    '/api/webhook': {
      post: {
        tags: ['Webhooks'],
        summary: 'Приём webhook GitHub/GitVerse',
        security: [],
        description:
          '**GitHub:** HMAC-SHA256 в `X-Hub-Signature-256` с секретом `WEBHOOK_SECRET`.\n\n' +
          '**GitVerse:** HMAC не поддерживает — передаёт общий секрет в `Authorization: Bearer <WEBHOOK_SECRET_GITVERSE>`.\n\n' +
          'Без валидного секрета запрос отклоняется.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                description: 'Push-событие GitHub (`commits[]`) или GitVerse (`totalCommits`).',
                properties: {
                  ref: { type: 'string', example: 'refs/heads/master' },
                  totalCommits: { type: 'integer', example: 1 },
                  repository: { type: 'object', properties: { name: { type: 'string' }, full_name: { type: 'string' } } }
                }
              }
            }
          }
        },
        responses: {
          200: {
            description: 'Событие обработано',
            content: {
              'application/json': { schema: { type: 'object', properties: { message: { type: 'string' } } } }
            }
          },
          401: errorResponse,
          503: { description: 'Секрет webhook не настроен' }
        }
      }
    },
    '/api/init-db': {
      get: {
        tags: ['System'],
        summary: 'Инициализация и миграция D1',
        description: 'Идемпотентно создаёт таблицы и применяет миграции.',
        responses: {
          200: {
            description: 'База готова',
            content: {
              'application/json': {
                schema: { type: 'object', properties: { message: { type: 'string' } } }
              }
            }
          },
          401: errorResponse
        }
      }
    }
  }
};

export default openapiSpec;
