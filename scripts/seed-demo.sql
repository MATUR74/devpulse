-- Демо-данные для локальной D1 (только для скриншотов/презентаций).
-- Прод-база не затрагивается: запускать с флагом --local.
--   npx wrangler d1 execute devpulse-db --local --file scripts/seed-demo.sql

INSERT INTO activity_logs (source, text, time, branch, type, platform, created_at) VALUES
-- сегодня
('MATUR74/business-dashboard', 'feat: GitVerse webhook authorization token', '09:14', 'master', 'code', 'github', datetime('now')),
('MATUR74/business-dashboard', 'fix: D1 created_at migration for legacy tables', '10:02', 'master', 'code', 'github', datetime('now')),
('MATUR74/DevPulse', 'feat: AI rules engine with DeepSeek prompts', '11:37', 'master', 'code', 'gitverse', datetime('now')),
('MATUR74/DevPulse', 'perf: cache dashboard aggregates in D1', '13:05', 'master', 'code', 'gitverse', datetime('now')),

-- вчера
('MATUR74/business-dashboard', 'refactor: split worker handlers into routes table', '09:20', 'master', 'code', 'github', datetime('now', '-1 day')),
('MATUR74/business-dashboard', 'feat: timing-safe password comparison', '11:05', 'master', 'code', 'github', datetime('now', '-1 day')),
('MATUR74/ai-chrome-assistant', 'feat: streaming responses in side panel', '12:40', 'master', 'code', 'github', datetime('now', '-1 day')),
('MATUR74/DevPulse', 'feat: GitVerse stats sync via public API', '14:12', 'master', 'code', 'gitverse', datetime('now', '-1 day')),
('MATUR74/DevPulse', 'test: webhook signature verification cases', '16:48', 'master', 'code', 'gitverse', datetime('now', '-1 day')),

-- позавчера
('MATUR74/business-dashboard', 'feat: composio sync command with fallback', '10:11', 'master', 'code', 'github', datetime('now', '-2 day')),
('MATUR74/business-dashboard', 'chore: security headers and CSP', '12:26', 'master', 'code', 'github', datetime('now', '-2 day')),
('MATUR74/nurture-ai', 'feat: onboarding flow for new workspaces', '15:03', 'master', 'code', 'github', datetime('now', '-2 day')),
('MATUR74/DevPulse', 'fix: empty state for activity feed', '17:31', 'master', 'code', 'gitverse', datetime('now', '-2 day')),

-- 3 дня назад
('MATUR74/business-dashboard', 'feat: full logs endpoint with pagination', '09:48', 'master', 'code', 'github', datetime('now', '-3 day')),
('MATUR74/business-dashboard', 'refactor: dashboard KPI aggregation', '11:19', 'master', 'code', 'github', datetime('now', '-3 day')),
('MATUR74/business-dashboard', 'fix: source field crash on empty repo list', '14:55', 'master', 'code', 'github', datetime('now', '-3 day')),
('MATUR74/DevPulse', 'feat: weekly commit chart data', '16:22', 'master', 'code', 'gitverse', datetime('now', '-3 day')),

-- 4 дня назад
('MATUR74/business-dashboard', 'chore: eslint flat config + deps', '10:34', 'master', 'code', 'github', datetime('now', '-4 day')),
('MATUR74/test-bridge', 'feat: message queue backpressure', '13:07', 'main', 'code', 'github', datetime('now', '-4 day')),
('MATUR74/DevPulse', 'docs: local development guide', '15:41', 'master', 'code', 'gitverse', datetime('now', '-4 day')),

-- 5 дней назад
('MATUR74/business-dashboard', 'feat: auth middleware for internal API', '09:02', 'master', 'code', 'github', datetime('now', '-5 day')),
('MATUR74/business-dashboard', 'fix: webhook payload size limit', '11:58', 'master', 'code', 'github', datetime('now', '-5 day')),
('MATUR74/ai-chrome-assistant', 'perf: reduce bundle size by 18%', '14:33', 'master', 'code', 'github', datetime('now', '-5 day')),
('MATUR74/DevPulse', 'feat: integrations health panel', '16:09', 'master', 'code', 'gitverse', datetime('now', '-5 day')),

-- 6 дней назад
('MATUR74/business-dashboard', 'chore: CI checks for lint and tests', '10:45', 'master', 'code', 'github', datetime('now', '-6 day')),
('MATUR74/nurture-ai', 'fix: retry failed tool calls', '14:21', 'master', 'code', 'github', datetime('now', '-6 day')),
('MATUR74/DevPulse', 'refactor: shared response helpers', '17:14', 'master', 'code', 'gitverse', datetime('now', '-6 day'));

-- Снимки статистики GitHub/GitVerse (заполняют KPI-карточки)
INSERT INTO activity_logs (source, text, time, branch, type, platform, created_at) VALUES
('composio_stats', '{"openIssues":4,"openPrs":2}', 'Just now', 'auto', 'composio_stats', 'github', datetime('now')),
('gitverse_stats', '{"openIssues":2,"openPrs":1}', 'Just now', 'auto', 'gitverse_stats', 'gitverse', datetime('now')),
('Composio', '[Composio] Sync OK - GitHub connected. Repositories found: 4', 'Just now', 'auto', 'agent', 'github', datetime('now')),
('DeepSeek', '💡 DeepSeek Tip: Держи ритм — один осмысленный коммит в день важнее редких больших заливок.', 'Just now', 'auto', 'agent', 'github', datetime('now'));
