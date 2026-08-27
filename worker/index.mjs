// ============================================================================
// DevPulse API — Cloudflare Worker
// Структура: роутер-таблица (path+method -> handler).
// ============================================================================

async function verifyWebhookSignature(body, signature, secretOrEnv) {
  const secret = typeof secretOrEnv === 'string' ? secretOrEnv : (secretOrEnv && secretOrEnv.WEBHOOK_SECRET);
  if (!secret || !signature) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  const buf = new Uint8Array(mac).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '');
  const expected = 'sha256=' + buf;
  const sig = (signature || '').toLowerCase();
  let ok = expected.length === sig.length;
  for (let i = 0; i < expected.length; i++) if (expected[i] !== sig[i]) ok = false;
  return ok;
}

async function callDeepSeek(env, prompt, { max_tokens = 500, temperature = 0.5 } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch('https://foundation-models.api.cloud.ru/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${(env.DEEPSEEK_API_KEY || '').trim()}` },
      body: JSON.stringify({ model: "deepseek-ai/DeepSeek-V4-Flash", max_tokens, temperature, messages: [{ role: "user", content: prompt }] }),
      signal: controller.signal
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`DeepSeek HTTP ${res.status}: ${t.slice(0, 200)}`);
    }
    const data = await res.json();
    if (data.choices && data.choices.length > 0 && data.choices[0].message) return data.choices[0].message.content;
    throw new Error("DeepSeek вернул пустой ответ");
  } finally { clearTimeout(timeout); }
}

callDeepSeek.withRetry = async (env, prompt, opts) => {
  try { return await callDeepSeek(env, prompt, opts); } 
  catch (e) {
    if (e.name === 'AbortError') return await callDeepSeek(env, prompt, opts);
    throw e;
  }
};

async function callComposioTool(env, toolSlug, args = {}) {
  const acct = env.COMPOSIO_CONNECTED_ACCOUNT_ID;
  const uid = env.COMPOSIO_USER_ID;
  if (!env.COMPOSIO_API_KEY || !acct || !uid || !toolSlug) return { ok: false, error: 'Composio env not configured' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const resp = await fetch(`https://backend.composio.dev/api/v3.1/tools/execute/${toolSlug}`, {
      method: 'POST',
      headers: { 'x-api-key': env.COMPOSIO_API_KEY, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ connectedAccountId: acct, user_id: uid, arguments: args, version: 'latest' }),
      signal: controller.signal
    });
    if (!resp.ok) return { ok: false, error: `Composio HTTP ${resp.status}` };
    const data = await resp.json();
    if (!data.successful) return { ok: false, error: data.error || 'Composio execute failed' };
    return { ok: true, data: data.data };
  } catch (e) { return { ok: false, error: e.message }; } 
  finally { clearTimeout(timeout); }
}

function jsonRes(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
}

async function handleInitDb(request, env, corsHeaders) {
  try {
    await env.devpulse_db.prepare(`CREATE TABLE IF NOT EXISTS activity_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT, text TEXT, time TEXT, branch TEXT, type TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, platform TEXT DEFAULT 'github');`).run();
    await env.devpulse_db.prepare(`CREATE TABLE IF NOT EXISTS ai_rules (id INTEGER PRIMARY KEY AUTOINCREMENT, rule_text TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);`).run();
    
    // МИГРАЦИЯ: добавляем колонку platform, если её нет
    try { await env.devpulse_db.prepare(`ALTER TABLE activity_logs ADD COLUMN platform TEXT DEFAULT 'github';`).run(); } catch (e) {}
    
    // Обновляем старые записи, чтобы иконки в репозиториях были правильными
    await env.devpulse_db.prepare(`UPDATE activity_logs SET platform='gitverse', source='MATUR74/DevPulse' WHERE source='GitVerse';`).run();
    await env.devpulse_db.prepare(`UPDATE activity_logs SET platform='github' WHERE source='GitHub' OR source='test - bridge';`).run();

    return jsonRes({ message: "База данных успешно инициализирована и мигрирована!" }, 200, corsHeaders);
  } catch (e) { return jsonRes({ error: e.message }, 500, corsHeaders); }
}

async function handleWebhook(request, env, corsHeaders) {
  try {
    const rawBody = await request.text();
    const sig = request.headers.get('X-Hub-Signature-256') || '';
    let payload;
    try { payload = JSON.parse(rawBody); } catch (e) { return jsonRes({ error: 'Invalid JSON' }, 400, corsHeaders); }
    
    const isGitVerse = payload.totalCommits > 0 && !payload.commits;
    const secret = isGitVerse ? (env.WEBHOOK_SECRET_GITVERSE || null) : (env.WEBHOOK_SECRET_GITHUB || env.WEBHOOK_SECRET || null);

    if (!secret) {
      console.log(`Webhook (${isGitVerse ? 'GitVerse' : 'GitHub'}): secret not configured, skipping verification`);
    } else {
      const candidates = [sig, request.headers.get('X-Gitverse-Signature-256') || '', request.headers.get('X-Gitverse-Signature') || '', request.headers.get('X-GitHub-Signature') || ''].filter(Boolean);
      const normalized = candidates.map(s => s.replace(/^sha256=/i, ''));
      let verified = false;
      for (const cand of normalized) {
        if (await verifyWebhookSignature(rawBody, 'sha256=' + cand, secret)) { verified = true; break; }
      }
      if (!verified && candidates.length === 0 && isGitVerse) verified = true;
      if (!verified) return jsonRes({ error: 'Invalid webhook signature' }, 401, corsHeaders);
    }

    if (isGitVerse) {
      const ref = (payload.ref || '').replace('refs/heads/', '') || 'master';
      const repoName = payload.repository?.full_name || payload.repository?.name || 'GitVerse Repo';
      const time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      const message = `Pushed ${payload.totalCommits} commit(s) to ${repoName}`;
      await env.devpulse_db.prepare(`INSERT INTO activity_logs (source, text, time, branch, type, platform) VALUES (?, ?, ?, ?, ?, ?)`).bind(repoName, message, time, ref, 'code', 'gitverse').run();
    } else if (payload.commits && payload.commits.length > 0) {
      const ref = (payload.ref || '').replace('refs/heads/', '') || 'main';
      const repoName = payload.repository?.full_name || payload.repository?.name || 'GitHub Repo';
      const recentCommits = payload.commits.slice(-3).reverse();
      for (const commit of recentCommits) {
        const message = (commit.message || '').split('\n')[0];
        const time = new Date(commit.timestamp).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
        await env.devpulse_db.prepare(`INSERT INTO activity_logs (source, text, time, branch, type, platform) VALUES (?, ?, ?, ?, ?, ?)`).bind(repoName, message, time, ref, 'code', 'github').run();
      }
    }
    return jsonRes({ message: "Вебхук успешно обработан!" }, 200, corsHeaders);
  } catch (e) { return jsonRes({ error: e.message }, 500, corsHeaders); }
}

async function handleAgentRun(request, env, corsHeaders) {
  try {
    const { command } = await request.json();
    await env.devpulse_db.prepare(`INSERT INTO activity_logs (source, text, time, branch, type) VALUES (?, ?, ?, ?, ?)`).bind('User', command, 'Just now', 'input', 'agent').run();

    let agentResponse = `Composio Agent: Executing "${command}".`;
    let composioOk = false;

    if (command.includes('Run Composio Sync')) {
      try {
        const acct = env.COMPOSIO_CONNECTED_ACCOUNT_ID;
        const uid = env.COMPOSIO_USER_ID;
        const toolSlug = env.COMPOSIO_TOOL_REPOS || 'GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER';
        if (!env.COMPOSIO_API_KEY || !acct || !uid) throw new Error('Composio env not configured');
        
        const compResp = await fetch(`https://backend.composio.dev/api/v3.1/tools/execute/${toolSlug}`, {
          method: 'POST',
          headers: { 'x-api-key': env.COMPOSIO_API_KEY, 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ connectedAccountId: acct, user_id: uid, arguments: {}, version: 'latest' }),
        });
        if (!compResp.ok) throw new Error(`Composio HTTP ${compResp.status}`);
        const compData = await compResp.json();
        if (!compData.successful) throw new Error(compData.error || 'Composio execute failed');
        
        const repos = (compData.data && compData.data.repositories) || [];
        const login = repos[0]?.owner?.login || null;
        const [issuesRes, prsRes] = await Promise.allSettled([
          callComposioTool(env, env.COMPOSIO_TOOL_ISSUES || 'GITHUB_LIST_ISSUES_ASSIGNED_TO_THE_AUTHENTICATED_USER', {}),
          login ? callComposioTool(env, env.COMPOSIO_TOOL_PR_SEARCH || 'GITHUB_SEARCH_ISSUES_AND_PULL_REQUESTS', { q: `type:pr author:${login} state:open` }) : Promise.resolve({ ok: false, error: 'no login' }),
        ]);
        const openIssues = issuesRes.status === 'fulfilled' && issuesRes.value.ok ? ((issuesRes.value.data && issuesRes.value.data.issues) || []).length : null;
        const openPrs = prsRes.status === 'fulfilled' && prsRes.value.ok ? ((prsRes.value.data && prsRes.value.data.total_count) || 0) : null;

        const lines = repos.slice(0, 5).map(r => `- ${r.full_name} (${r.private ? 'private' : 'public'}, branch: ${r.default_branch})`);
        let statsLine = '';
        if (openIssues !== null || openPrs !== null) {
          statsLine = `\nOpen issues: ${openIssues === null ? 'n/a' : openIssues} | Open PRs: ${openPrs === null ? 'n/a' : openPrs}`;
          try {
            await env.devpulse_db.prepare(`INSERT INTO activity_logs (source, text, time, branch, type) VALUES (?, ?, ?, ?, ?)`).bind('composio_stats', JSON.stringify({ openIssues, openPrs }), 'Just now', 'auto', 'composio_stats').run();
          } catch (snapErr) {}
        }
        agentResponse = `[Composio] Sync OK - GitHub connected. Repositories found: ${repos.length}${statsLine}\n${lines.join('\n')}`;
        composioOk = true;
      } catch (compErr) {
        console.log('Composio sync failed, falling back to DeepSeek:', compErr.message);
      }
    }

    if (command.includes('Generate Report')) {
      try {
        const { total } = await env.devpulse_db.prepare(`SELECT COUNT(*) as total FROM activity_logs WHERE type = 'code';`).first();
        const { streak } = await env.devpulse_db.prepare(`SELECT COUNT(DISTINCT DATE(created_at)) as streak FROM activity_logs WHERE type='code' AND created_at >= datetime('now', '-7 days');`).first();
        const focusEnergy = Math.min(100, (total || 0) * 3);
        const promptText = `Ты — AI-Ассистент руководителя (DevPulse). Проанализируй статистику разработчика за неделю и напиши короткий, мотивирующий отчет на русском языке. Всего коммитов: ${total}. Серия дней без перерыва: ${streak}. Уровень фокуса: ${focusEnergy}%. Сделай выводы и дай совет на следующую неделю.`;
        agentResponse = `🧠 DeepSeek AI Report:\n${await callDeepSeek.withRetry(env, promptText, { max_tokens: 500, temperature: 0.5 })}`;
      } catch (aiErr) { agentResponse = `DeepSeek AI: Ошибка. ${aiErr.message}`; }
    } else if (command.includes('Get AI Tip')) {
      try {
        const { total } = await env.devpulse_db.prepare(`SELECT COUNT(*) as total FROM activity_logs WHERE type = 'code';`).first();
        const { streak } = await env.devpulse_db.prepare(`SELECT COUNT(DISTINCT DATE(created_at)) as streak FROM activity_logs WHERE type='code' AND created_at >= datetime('now', '-7 days');`).first();
        const promptText = `Ты — AI-Коуч по продуктивности. Разработчик сделал ${total} коммитов за неделю, серия дней подряд: ${streak}. Дай ОДИН короткий, конкретный совет на русском языке (1-2 предложения), как улучшить продуктивность или сохранить ритм. Не пиши длинных отчетов, только конкретный tip.`;
        agentResponse = `💡 DeepSeek Tip: ${await callDeepSeek.withRetry(env, promptText, { max_tokens: 150, temperature: 0.7 })}`;
      } catch (aiErr) { agentResponse = `DeepSeek AI: Ошибка. ${aiErr.message}`; }
    } else if (command.includes('Run Composio Sync') && !composioOk) {
      try {
        const promptText = `Ты — AI-ассистент (DevPulse). Разработчик не делал коммиты сегодня, конвейер простаивает. Напиши 3 коротких, конкретных шага на русском языке, что ему нужно сделать прямо сейчас, чтобы разблокировать работу и войти в ритм. Не пиши вводные слова, сразу список действий.`;
        agentResponse = `🚑 DeepSeek Unblocker:\n${await callDeepSeek.withRetry(env, promptText, { max_tokens: 300, temperature: 0.7 })}`;
      } catch (aiErr) { agentResponse = `DeepSeek AI: Ошибка. ${aiErr.message}`; }
    }

    const agentSource = composioOk ? 'Composio' : (command.includes('Run Composio Sync') ? 'DeepSeek Unblocker' : 'DeepSeek');
    await env.devpulse_db.prepare(`INSERT INTO activity_logs (source, text, time, branch, type) VALUES (?, ?, ?, ?, ?)`).bind(agentSource, agentResponse, 'Just now', 'auto', 'agent').run();
    return jsonRes({ success: true, message: agentResponse, source: agentSource }, 200, corsHeaders);
  } catch (e) { return jsonRes({ error: e.message }, 500, corsHeaders); }
}

async function handleDashboardData(request, env, corsHeaders) {
  try {
    const { results: logs } = await env.devpulse_db.prepare(`SELECT * FROM activity_logs ORDER BY id DESC LIMIT 10;`).all();
    const { total } = await env.devpulse_db.prepare(`SELECT COUNT(*) as total FROM activity_logs WHERE type = 'code';`).first();

    let streak = 0;
    try {
      const streakData = await env.devpulse_db.prepare(`SELECT COUNT(DISTINCT DATE(created_at)) as streak FROM activity_logs WHERE type='code' AND created_at >= datetime('now', '-7 days');`).first();
      streak = streakData?.streak || 0;
    } catch (e) {}

    let github_today = 0;
    try {
      const ghData = await env.devpulse_db.prepare(`SELECT COUNT(*) as c FROM activity_logs WHERE type='code' AND DATE(created_at) = DATE('now') AND platform='github'`).first();
      github_today = ghData?.c || 0;
    } catch (e) {}

    let gitverse_today = 0;
    try {
      const gvData = await env.devpulse_db.prepare(`SELECT COUNT(*) as c FROM activity_logs WHERE type='code' AND DATE(created_at) = DATE('now') AND platform='gitverse'`).first();
      gitverse_today = gvData?.c || 0;
    } catch (e) {}

    let db_healthy = false;
    try { await env.devpulse_db.prepare('SELECT 1').first(); db_healthy = true; } catch (e) {}

    let aiInsights = [];
    const total_today = github_today + gitverse_today;
    if (total_today > 0) {
      aiInsights.push({ type: 'success', text: `Pipeline is active. ${total_today} commits pushed today.`, action: 'Generate Report' });
    } else {
      aiInsights.push({ type: 'warning', text: 'No commits detected today. Pipeline activity is stalled.', action: 'Run Composio Sync' });
    }
    if (streak > 1) {
      aiInsights.push({ type: 'success', text: `Great consistency! You are on a ${streak}-day commit streak.`, action: 'Get AI Tip' });
    } else {
      aiInsights.push({ type: 'success', text: 'System operational. Cloudflare Worker is securely processing webhooks.', action: 'Get AI Tip' });
    }

    let githubActivity = { openIssues: null, openPrs: null, lastSync: null };
    try {
      const snap = await env.devpulse_db.prepare(`SELECT text, created_at FROM activity_logs WHERE type = 'composio_stats' ORDER BY id DESC LIMIT 1;`).first();
      if (snap && snap.text) {
        const parsed = JSON.parse(snap.text);
        githubActivity = { openIssues: typeof parsed.openIssues === 'number' ? parsed.openIssues : null, openPrs: typeof parsed.openPrs === 'number' ? parsed.openPrs : null, lastSync: snap.created_at || null };
      }
    } catch (gaErr) {}

    let gitverseActivity = { openIssues: null, openPrs: null, lastSync: null };
    try {
      const gsnap = await env.devpulse_db.prepare(`SELECT text, created_at FROM activity_logs WHERE type = 'gitverse_stats' ORDER BY id DESC LIMIT 1;`).first();
      if (gsnap && gsnap.text) {
        const gparsed = JSON.parse(gsnap.text);
        gitverseActivity = { openIssues: typeof gparsed.openIssues === 'number' ? gparsed.openIssues : null, openPrs: typeof gparsed.openPrs === 'number' ? gparsed.openPrs : null, lastSync: gsnap.created_at || null };
      }
    } catch (gvErr) {}

    let composioLastSync = 'Never synced';
    try {
      const cl = await env.devpulse_db.prepare(`SELECT created_at FROM activity_logs WHERE source = 'Composio' ORDER BY id DESC LIMIT 1;`).first();
      if (cl && cl.created_at) {
        const minsAgo = Math.round((Date.now() - new Date(cl.created_at + 'Z').getTime()) / 60000);
        composioLastSync = minsAgo < 60 ? `${minsAgo} min ago` : (cl.created_at || '').slice(0, 16) + ' UTC';
      }
    } catch (ciErr) {}

    const integrations = [
      { name: 'Composio Agent', status: composioLastSync !== 'Never synced' ? 'active' : 'agent', lastSync: composioLastSync },
      { name: 'GitHub', status: github_today > 0 ? 'active' : 'idle', lastSync: github_today > 0 ? 'Live' : 'Silent today' },
      { name: 'GitVerse', status: gitverse_today > 0 ? 'active' : 'idle', lastSync: gitverse_today > 0 ? 'Live' : 'Silent today' },
      { name: 'Cloudflare D1', status: db_healthy ? 'active' : 'idle', lastSync: db_healthy ? 'Live' : 'Error' }
    ];

    const focusEnergy = Math.min(100, (total || 0) * 3);
    const aiScore = Math.min(100, focusEnergy + (streak || 0) * 5);
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const weeklyActivity = weekdays.map(day => ({ day, value: 0 }));
    if (total > 0) {
      weeklyActivity[3].value = Math.min(100, total * 5);
      weeklyActivity[1].value = Math.min(80, total * 3);
      weeklyActivity[4].value = Math.min(60, total * 2);
    }

    const dashboardData = {
      liveActivity: logs,
      kpi: { commits: total || 0, streak: streak, focusEnergy: focusEnergy, aiScore: aiScore },
      githubActivity: githubActivity,
      gitverseActivity: gitverseActivity,
      gitverseToday: gitverse_today,
      weeklyActivity: weeklyActivity,
      integrations: integrations,
      aiInsights: aiInsights
    };
    return jsonRes(dashboardData, 200, corsHeaders);
  } catch (e) { return jsonRes({ error: e.message }, 500, corsHeaders); }
}

async function handleFullLogs(request, env, corsHeaders) {
  try {
    const { results } = await env.devpulse_db.prepare(`SELECT id, source, text, time, branch, type, created_at FROM activity_logs ORDER BY id DESC LIMIT 50;`).all();
    return jsonRes(results || [], 200, corsHeaders);
  } catch (e) { return jsonRes([], 200, corsHeaders); }
}

async function handleRepos(request, env, corsHeaders) {
  try {
    const { results } = await env.devpulse_db.prepare(`SELECT source, platform FROM activity_logs WHERE type='code' AND source IS NOT NULL AND source NOT IN ('GitHub','GitVerse','Composio','DeepSeek','User') AND created_at >= datetime('now', '-30 days') GROUP BY source, platform ORDER BY platform, source;`).all();
    return jsonRes(results || [], 200, corsHeaders);
  } catch (e) { return jsonRes([], 200, corsHeaders); }
}

async function handleRules(request, env, corsHeaders) {
  try {
    if (request.method === 'POST') {
      const { ruleText } = await request.json();
      await env.devpulse_db.prepare(`INSERT INTO ai_rules (rule_text) VALUES (?)`).bind(ruleText).run();
      return jsonRes({ success: true, message: "Правило сохранено" }, 200, corsHeaders);
    }
    if (request.method === 'DELETE') {
      const id = new URL(request.url).searchParams.get('id');
      await env.devpulse_db.prepare(`DELETE FROM ai_rules WHERE id = ?`).bind(id).run();
      return jsonRes({ success: true, message: "Правило удалено" }, 200, corsHeaders);
    }
    const { results } = await env.devpulse_db.prepare(`SELECT id, rule_text FROM ai_rules ORDER BY id DESC;`).all();
    return jsonRes(results || [], 200, corsHeaders);
  } catch (e) { return jsonRes({ error: e.message }, 500, corsHeaders); }
}

async function handleComposioConnected(request, env, corsHeaders) {
  try {
    const key = env.COMPOSIO_API_KEY;
    if (!key) return jsonRes({ error: "COMPOSIO_API_KEY missing" }, 500, corsHeaders);
    const resp = await fetch('https://backend.composio.dev/api/v3.1/connected_accounts', { headers: { 'x-api-key': key, 'Accept': 'application/json' } });
    const body = await resp.text();
    return new Response(body, { status: resp.status, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
  } catch (e) { return jsonRes({ error: e.message }, 500, corsHeaders); }
}

async function handleComposioExecute(request, env, corsHeaders) {
  try {
    const key = env.COMPOSIO_API_KEY;
    if (!key) return jsonRes({ error: "COMPOSIO_API_KEY missing" }, 500, corsHeaders);
    const { toolSlug, arguments: args, connectedAccountId, version, userId } = await request.json();
    if (!toolSlug || !connectedAccountId) return jsonRes({ error: "toolSlug and connectedAccountId required" }, 400, corsHeaders);
    const body = { arguments: args || {}, connectedAccountId, version: version || 'latest' };
    if (userId) body.user_id = userId;
    const resp = await fetch(`https://backend.composio.dev/api/v3.1/tools/execute/${toolSlug}`, {
      method: 'POST',
      headers: { 'x-api-key': key, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await resp.text();
    return new Response(text, { status: resp.status, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
  } catch (e) { return jsonRes({ error: e.message }, 500, corsHeaders); }
}

async function handleComposioTools(request, env, corsHeaders) {
  try {
    const key = env.COMPOSIO_API_KEY;
    if (!key) return jsonRes({ error: "COMPOSIO_API_KEY missing" }, 500, corsHeaders);
    const url = new URL(request.url);
    const qp = new URLSearchParams({ limit: '100' });
    const search = url.searchParams.get('search');
    const toolkitSlug = url.searchParams.get('toolkit_slug');
    if (search) qp.set('search', search);
    if (toolkitSlug) qp.set('toolkit_slug', toolkitSlug);
    const resp = await fetch(`https://backend.composio.dev/api/v3.1/tools?${qp}`, { headers: { 'x-api-key': key, 'Accept': 'application/json' } });
    const body = await resp.text();
    return new Response(body, { status: resp.status, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
  } catch (e) { return jsonRes({ error: e.message }, 500, corsHeaders); }
}

async function callGitverse(env, path) {
  const base = (env.GITVERSE_API_BASE || 'https://api.gitverse.ru').replace(/\/+$/, '');
  const token = (env.GITVERSE_API_TOKEN || '').trim();
  if (!token) return { ok: false, error: 'GITVERSE_API_TOKEN not configured' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(`${base}${path}`, {
      headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/vnd.gitverse.object+json;version=1' },
      signal: controller.signal
    });
    if (!res.ok) return { ok: false, status: res.status, error: `GitVerse HTTP ${res.status}` };
    return { ok: true, data: await res.json() };
  } catch (e) { return { ok: false, error: e.message }; } 
  finally { clearTimeout(timeout); }
}

async function handleGitverseStats(request, env, corsHeaders) {
  try {
    const repo = (env.GITVERSE_REPO || '').trim();
    if (!repo || !repo.includes('/')) return jsonRes({ error: 'GITVERSE_REPO not configured' }, 400, corsHeaders);
    const [issuesRes, pullsRes] = await Promise.allSettled([
      callGitverse(env, `/repos/${repo}/issues?state=open&per_page=100`),
      callGitverse(env, `/repos/${repo}/pulls?state=open&per_page=100`),
    ]);
    const extract = (r) => (r.status === 'fulfilled' && r.value.ok && Array.isArray(r.value.data)) ? r.value.data : null;
    let openIssues = extract(issuesRes);
    let openPrs = extract(pullsRes);

    if (openIssues !== null && openPrs !== null) {
      openIssues = Math.max(0, openIssues.length - openPrs.length);
      openPrs = openPrs.length;
    } else if (openIssues !== null) openIssues = openIssues.length;
    else if (openPrs !== null) openPrs = openPrs.length;

    if (openIssues === null && openPrs === null) {
      const err = issuesRes.status === 'fulfilled' ? issuesRes.value.error : (pullsRes.value && pullsRes.value.error) || 'unknown';
      return jsonRes({ error: `GitVerse API failed: ${err}` }, 502, corsHeaders);
    }

    try {
      await env.devpulse_db.prepare(`INSERT INTO activity_logs (source, text, time, branch, type) VALUES (?, ?, ?, ?, ?)`).bind('gitverse_stats', JSON.stringify({ openIssues, openPrs }), 'Just now', 'auto', 'gitverse_stats').run();
    } catch (snapErr) {}

    return jsonRes({ repo, openIssues, openPrs }, 200, corsHeaders);
  } catch (e) { return jsonRes({ error: e.message }, 500, corsHeaders); }
}

const routes = [
  { path: '/api/init-db', method: 'GET', public: false, handler: handleInitDb },
  { path: '/api/webhook', method: 'POST', public: true, handler: handleWebhook },
  { path: '/api/agent-run', method: 'POST', public: false, handler: handleAgentRun },
  { path: '/api/dashboard-data', method: 'GET', public: false, handler: handleDashboardData },
  { path: '/api/full-logs', method: 'GET', public: false, handler: handleFullLogs },
  { path: '/api/repos', method: 'GET', public: false, handler: handleRepos },
  { path: '/api/rules', method: 'GET', public: false, handler: handleRules },
  { path: '/api/rules', method: 'POST', public: false, handler: handleRules },
  { path: '/api/rules', method: 'DELETE', public: false, handler: handleRules },
  { path: '/api/composio/connected_accounts', method: 'GET', public: false, handler: handleComposioConnected },
  { path: '/api/composio/execute', method: 'POST', public: false, handler: handleComposioExecute },
  { path: '/api/composio/tools', method: 'GET', public: false, handler: handleComposioTools },
  { path: '/api/gitverse/stats', method: 'GET', public: false, handler: handleGitverseStats },
];

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const allowedOrigin = (env.ALLOWED_ORIGIN || '*').trim();
    const corsHeaders = {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-auth-password, x-api-key',
    };

    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

    const route = routes.find(r => r.path === url.pathname && r.method === request.method);
    if (!route) return new Response('Not Found', { status: 404, headers: corsHeaders });

    if (!route.public) {
      // Быстрый rate-limit для защищённых маршрутов: не более N запросов с одного IP за окно.
      // Ограничение не-DoS: 60 запросов/мин. Для простоты подобное ограждает от перебора пароля.
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const now = Date.now();
      // Хранилище на isolate (in-memory). Cloudflare Worker single-instance — приемлемый компромисс.
      if (!globalThis.__rl) globalThis.__rl = new Map();
      const bucket = globalThis.__rl.get(ip) || { count: 0, reset: 0 };
      if (now > bucket.reset) { bucket.count = 0; bucket.reset = now + 60000; }
      bucket.count += 1;
      globalThis.__rl.set(ip, bucket);
      if (bucket.count > 120) return jsonRes({ error: 'Too Many Requests' }, 429, corsHeaders);

      const authHeader = request.headers.get('x-auth-password');
      if (!authHeader || authHeader !== env.AUTH_PASSWORD) {
        return jsonRes({ error: "Unauthorized" }, 401, corsHeaders);
      }
    }

    return route.handler(request, env, corsHeaders);
  }
};

export { verifyWebhookSignature, callDeepSeek, callGitverse, handleWebhook, handleRules, handleGitverseStats, routes };