import { useState, useEffect, useCallback } from 'react';
import { 
  Code2, GitBranch, Cloud, BrainCircuit, 
  Flame, Terminal, Zap, CheckCircle2, AlertCircle, 
  Activity, Github, Cpu, Network, Sparkles, Command, Bot, X, Database, Plus, Trash2, Lock, LogOut,
  CircleDot, GitPullRequest
} from 'lucide-react';

// Локально можно указать VITE_API_URL=/api (см. vite.config.js — прокси на wrangler dev).
const API_URL = (import.meta.env.VITE_API_URL || 'https://devpulse-api.cryonics-fx.workers.dev/api').replace(/\/+$/, '');

const INITIAL_DATA = {
  user: { name: "MATUR 74", role: "AI Integrator" },
  techStack: {
    AI: ['Composio', 'DeepSeek', 'GitVerse'],
    Backend: ['Cloudflare Workers', 'D1 Database', 'PostgreSQL'],
    Frontend: ['React', 'Vite', 'TailwindCSS'],
    Infra: ['Docker', 'GitHub'],
  },
  kpi: { commits: 0, deployments: 12, focusEnergy: 0, streak: 0, aiScore: 0 },
  githubActivity: { openIssues: null, openPrs: null, lastSync: null },
  gitverseToday: 0,
  gitverseActivity: { openIssues: null, openPrs: null, lastSync: null },
  integrations: [
    { name: 'Composio Agent', status: 'agent', lastSync: 'Listening...' },
    { name: 'GitHub', status: 'idle', lastSync: 'Loading...' },
    { name: 'GitVerse', status: 'idle', lastSync: 'Not connected' },
    { name: 'Cloudflare D1', status: 'active', lastSync: 'Live' }
  ],
  weeklyActivity: [
    { day: 'Mon', value: 0 }, { day: 'Tue', value: 0 }, { day: 'Wed', value: 0 }, { day: 'Thu', value: 0 }, { day: 'Fri', value: 0 }, { day: 'Sat', value: 0 }, { day: 'Sun', value: 0 }
  ],
  weeklyTotal: 0,
  aiInsights: [
    { type: 'warning', text: 'No commits detected today. Pipeline activity is stalled.', action: 'Run Composio Sync' },
    { type: 'success', text: 'System operational. Cloudflare Worker is successfully processing webhooks.', action: 'Generate Report' }
  ],
  liveActivity: []
};

export default function DevPulseBento() {
  const [authPassword, setAuthPassword] = useState(localStorage.getItem('devpulse_auth') || '');
  const [tempPassword, setTempPassword] = useState('');
  const [authError, setAuthError] = useState(false);

  const [data, setData] = useState(INITIAL_DATA);
  const [terminalInput, setTerminalInput] = useState('');
  const [logs, setLogs] = useState([]);
  
  const [isLogsOpen, setIsLogsOpen] = useState(false);
  const [isReposOpen, setIsReposOpen] = useState(false);
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  
  const [fullLogs, setFullLogs] = useState([]);
  const [repos, setRepos] = useState([]);
  const [rules, setRules] = useState([]);
  const [newRule, setNewRule] = useState('');

  const apiFetch = useCallback(async (path, options = {}) => {
    const headers = { ...options.headers, 'x-auth-password': authPassword };
    const res = await fetch(`${API_URL}${path}`, { ...options, headers });
    if (res.status === 401) {
      setAuthError(true);
      localStorage.removeItem('devpulse_auth');
      setAuthPassword('');
      throw new Error("Unauthorized");
    }
    return res;
  }, [authPassword]);

  const handleLogin = (e) => {
    e.preventDefault();
    if (tempPassword) {
      fetch(`${API_URL}/dashboard-data`, { headers: { 'x-auth-password': tempPassword } })
      .then(res => {
        if (res.ok) {
          localStorage.setItem('devpulse_auth', tempPassword);
          setAuthPassword(tempPassword);
          setAuthError(false);
          setTempPassword('');
        } else { setAuthError(true); }
      }).catch(() => setAuthError(true));
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('devpulse_auth');
    setAuthPassword('');
    setLogs([]);
  };

  useEffect(() => {
    if (!authPassword) return;
    const fetchData = async () => {
      try {
        const response = await apiFetch('/dashboard-data');
        const serverData = await response.json();
        if (serverData.liveActivity) setLogs(serverData.liveActivity);
        if (serverData.kpi || serverData.weeklyActivity || serverData.integrations || serverData.aiInsights) {
          setData(prev => ({
            ...prev,
            kpi: serverData.kpi || prev.kpi,
            githubActivity: serverData.githubActivity || prev.githubActivity,
            gitverseToday: typeof serverData.gitverseToday === 'number' ? serverData.gitverseToday : prev.gitverseToday,
            gitverseActivity: serverData.gitverseActivity || prev.gitverseActivity,
            weeklyActivity: serverData.weeklyActivity || prev.weeklyActivity,
            weeklyTotal: typeof serverData.weeklyTotal === 'number' ? serverData.weeklyTotal : prev.weeklyTotal,
            integrations: serverData.integrations || prev.integrations,
            aiInsights: serverData.aiInsights || prev.aiInsights
          }));
        }
      } catch (error) { console.error("Ошибка загрузки данных:", error); }
    };
    fetchData();
    const interval = setInterval(fetchData, 5000);
    return () => clearInterval(interval);
  }, [authPassword, apiFetch]);

  const handleTerminalSubmit = async (e) => {
    if (e.key === 'Enter' && terminalInput.trim() !== '') {
      const command = terminalInput;
      setTerminalInput('');
      try {
        const res = await apiFetch('/agent-run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command }) });
        try {
          const data = await res.json();
          if (data && data.message) {
            // МГНОВЕННЫЙ ОТВЕТ: добавляем лог сразу сверху
            setLogs((prev) => [{ id: Date.now(), time: 'Just now', source: data.source || 'DeepSeek', text: data.message, type: 'agent' }, ...prev]);
          }
        } catch { /* если ответ не JSON, просто игнорируем (ответ придет через polling) */ }
      } catch (error) { console.error(error); }
    }
  };

  const handleAutoFix = async (actionName) => {
    try {
      await apiFetch('/agent-run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: `Auto-Fix triggered: ${actionName}` }) });
    } catch (error) { console.error(error); }
  };

  const openLogsModal = async () => {
    setIsLogsOpen(true);
    try { const res = await apiFetch('/full-logs'); const data = await res.json(); setFullLogs(Array.isArray(data) ? data : []); } catch { setFullLogs([]); }
  };

  const openReposModal = async () => {
    setIsReposOpen(true);
    try { const res = await apiFetch('/repos'); const data = await res.json(); setRepos(Array.isArray(data) ? data : []); } catch { setRepos([]); }
  };

  const openRulesModal = async () => {
    setIsRulesOpen(true);
    try { const res = await apiFetch('/rules'); const data = await res.json(); setRules(Array.isArray(data) ? data : []); } catch { setRules([]); }
  };

  const handleSaveRule = async () => {
    if (!newRule.trim()) return;
    try { await apiFetch('/rules', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ruleText: newRule }) }); setNewRule(''); openRulesModal(); } catch (e) { console.error(e); }
  };

  const handleDeleteRule = async (id) => {
    try { await apiFetch(`/rules?id=${id}`, { method: 'DELETE' }); openRulesModal(); } catch (e) { console.error(e); }
  };

  if (!authPassword) {
    return (
      <div className="min-h-screen bg-[#09090b] flex flex-col items-center justify-center p-4">
        <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-cyan-500/10 blur-[120px] rounded-full pointer-events-none"></div>
        <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-indigo-500/10 blur-[120px] rounded-full pointer-events-none"></div>
        <div className="bg-[#111827]/60 backdrop-blur-xl rounded-[2rem] border border-zinc-800 p-8 w-full max-w-md shadow-2xl relative z-10">
          <div className="flex justify-center mb-6"><div className="p-4 bg-indigo-500/10 rounded-2xl border border-indigo-500/30"><Lock className="text-indigo-400" size={32} /></div></div>
          <h2 className="text-2xl font-bold text-white text-center mb-2">DevPulse Access</h2>
          <p className="text-zinc-500 text-center text-sm mb-6">Введите пароль для доступа к панели управления</p>
          <form onSubmit={handleLogin} className="space-y-4">
            <input type="password" value={tempPassword} onChange={(e) => setTempPassword(e.target.value)} placeholder="Пароль..." className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500 text-center" autoFocus />
            {authError && <p className="text-rose-500 text-xs text-center">Неверный пароль. Доступ запрещен.</p>}
            <button type="submit" className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 rounded-xl text-white font-medium transition-colors">Разблокировать</button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-300 font-sans p-4 md:p-8 relative overflow-hidden flex flex-col items-center">
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-cyan-500/10 blur-[120px] rounded-full pointer-events-none"></div>
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-indigo-500/10 blur-[120px] rounded-full pointer-events-none"></div>

      {isLogsOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setIsLogsOpen(false)}>
          <div className="bg-[#111827] border border-zinc-800 rounded-2xl w-full max-w-4xl max-h-[80vh] overflow-hidden flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center p-6 border-b border-zinc-800">
              <h2 className="text-xl font-bold text-white flex items-center gap-2"><Database className="text-cyan-400" /> Cloudflare D1 Logs (Raw)</h2>
              <button onClick={() => setIsLogsOpen(false)} className="text-zinc-400 hover:text-white transition-colors"><X size={24} /></button>
            </div>
            <div className="p-6 overflow-y-auto font-mono text-xs text-zinc-400 space-y-2 break-all">
              {fullLogs.length > 0 ? fullLogs.map(log => (
                <div key={log.id} className="flex flex-col md:flex-row gap-2 md:gap-4 p-2 border-b border-zinc-800/50">
                  <span className="text-zinc-600 md:w-8">{log.id}</span>
                  <span className="text-cyan-400 md:w-24 truncate">[{log.source}]</span>
                  <span className="flex-1 text-zinc-300">{log.text}</span>
                  <span className="text-zinc-600 text-right">{log.created_at}</span>
                </div>
              )) : <p className="text-zinc-500 text-center py-10">Загрузка или логов пока нет...</p>}
            </div>
          </div>
        </div>
      )}

      {isReposOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setIsReposOpen(false)}>
          <div className="bg-[#111827] border border-zinc-800 rounded-2xl w-full max-w-md max-h-[80vh] overflow-hidden flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center p-6 border-b border-zinc-800">
              <h2 className="text-xl font-bold text-white flex items-center gap-2"><Network className="text-cyan-400" /> Connected Repositories</h2>
              <button onClick={() => setIsReposOpen(false)} className="text-zinc-400 hover:text-white transition-colors"><X size={24} /></button>
            </div>
            <div className="p-6 space-y-4">
              {repos.length > 0 ? repos.map((repo, i) => {
                const isGitVerse = repo.platform === 'gitverse' || repo.source === 'GitVerse';
                const RepoIcon = isGitVerse ? GitBranch : Github;
                return (
                  <div key={i} className="flex items-center gap-3 p-3 bg-zinc-900/50 rounded-xl border border-zinc-800">
                    <div className={`p-2 rounded-lg ${isGitVerse ? 'bg-orange-500/10' : 'bg-zinc-800'}`}>
                      <RepoIcon size={20} className={isGitVerse ? 'text-orange-400' : 'text-zinc-300'} />
                    </div>
                    <div className="flex-1">
                      <span className="font-medium text-white block">{repo.source}</span>
                      <span className={`text-[10px] font-medium uppercase tracking-wider ${isGitVerse ? 'text-orange-400' : 'text-zinc-500'}`}>{isGitVerse ? 'GitVerse' : 'GitHub'}</span>
                    </div>
                    <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></div>
                  </div>
                );
              }) : <p className="text-zinc-500 text-center py-10">Нет подключенных репозиториев.</p>}
            </div>
          </div>
        </div>
      )}

      {isRulesOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setIsRulesOpen(false)}>
          <div className="bg-[#111827] border border-zinc-800 rounded-2xl w-full max-w-lg max-h-[80vh] overflow-hidden flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center p-6 border-b border-zinc-800">
              <h2 className="text-xl font-bold text-white flex items-center gap-2"><BrainCircuit className="text-indigo-400" /> AI Rules Engine</h2>
              <button onClick={() => setIsRulesOpen(false)} className="text-zinc-400 hover:text-white transition-colors"><X size={24} /></button>
            </div>
            <div className="p-6 flex flex-col gap-4">
              <div className="flex gap-2">
                <input type="text" value={newRule} onChange={(e) => setNewRule(e.target.value)} placeholder="Например: Ругай меня, если нет коммитов 24 часа" className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-4 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500" />
                <button onClick={handleSaveRule} className="px-4 py-2 bg-orange-500 hover:bg-orange-600 rounded-lg text-white font-medium flex items-center gap-1"><Plus size={16} /> Add</button>
              </div>
              <div className="space-y-3 overflow-y-auto max-h-60 mt-2">
                {rules.length > 0 ? rules.map(rule => (
                  <div key={rule.id} className="flex items-center justify-between gap-3 p-3 bg-zinc-900/50 rounded-xl border border-zinc-800">
                    <div className="flex items-start gap-3"><Sparkles size={16} className="text-indigo-400 mt-0.5" /><span className="text-sm text-zinc-300">{rule.rule_text}</span></div>
                    <button onClick={() => handleDeleteRule(rule.id)} className="text-zinc-500 hover:text-rose-500 transition-colors shrink-0"><Trash2 size={16} /></button>
                  </div>
                )) : <p className="text-zinc-500 text-center py-10">Правила еще не заданы. Создайте первое!</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-[1400px] w-full relative z-10">
        <header className="flex justify-between items-center mb-8 h-14">
          <div className="text-2xl font-bold tracking-tight text-white flex items-baseline">
            DevPulse
            <span className="relative group cursor-pointer ml-1">
              <span className="text-zinc-700 group-hover:text-orange-500 transition-colors duration-300 drop-shadow-[0_0_10px_rgba(249,115,22,0.8)]">.</span>
              <span className="absolute top-full mt-4 left-1/2 -translate-x-1/2 w-max max-w-[300px] bg-black/90 backdrop-blur-md text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-red-500 to-amber-400 text-[11px] font-bold uppercase tracking-widest leading-relaxed px-5 py-4 rounded-xl opacity-0 transition-opacity duration-1000 ease-out group-hover:opacity-100 group-hover:duration-300 pointer-events-none text-center border border-orange-500/20 shadow-[0_10px_40px_rgba(249,115,22,0.15)] z-50">В память о цифровом пламени,<br/>которое никогда не гаснет</span>
            </span>
          </div>
          <nav className="hidden md:flex items-center gap-1 bg-zinc-900/50 backdrop-blur-md p-1.5 rounded-full border border-zinc-800/50">
            <button className="px-5 py-2 bg-zinc-800 text-white rounded-full shadow-sm text-sm font-medium transition-all">Dashboard</button>
            <button onClick={openReposModal} className="px-5 py-2 text-zinc-400 hover:text-white transition-all text-sm font-medium">Repositories</button>
            <button onClick={openRulesModal} className="px-5 py-2 text-zinc-400 hover:text-white transition-all text-sm font-medium">AI Rules</button>
          </nav>
          <button onClick={handleLogout} className="flex items-center gap-2 px-4 py-2 text-zinc-400 hover:text-white transition-colors text-sm font-medium"><LogOut size={16} /> <span className="hidden md:inline">Logout</span></button>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-12 gap-5 auto-rows-[minmax(180px,auto)]">
          
          {/* НОВАЯ ПАНЕЛЬ СТАТИСТИКИ GITHUB & GITVERSE (Полная ширина) */}
          <div className="lg:col-span-12 bg-[#111827]/60 backdrop-blur-xl rounded-[2rem] border border-zinc-800/60 p-5 flex flex-wrap items-center justify-around gap-4 hover:border-emerald-500/30 transition-colors">
            <div className="flex items-center gap-3">
              <Github size={20} className="text-cyan-400" />
              <div>
                <div className="text-lg font-bold text-white leading-none">{data.githubActivity?.openPrs ?? '—'}</div>
                <div className="text-[10px] text-zinc-500 uppercase tracking-wider mt-1.5">Open PRs</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <AlertCircle size={20} className="text-amber-400" />
              <div>
                <div className="text-lg font-bold text-white leading-none">{data.githubActivity?.openIssues ?? '—'}</div>
                <div className="text-[10px] text-zinc-500 uppercase tracking-wider mt-1.5">Open Issues</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <GitBranch size={20} className="text-orange-400" />
              <div>
                <div className="text-lg font-bold text-white leading-none">{data.gitverseToday ?? '—'}</div>
                <div className="text-[10px] text-zinc-500 uppercase tracking-wider mt-1.5">GitVerse Today</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <CircleDot size={20} className="text-fuchsia-400" />
              <div>
                <div className="text-lg font-bold text-white leading-none">{data.gitverseActivity?.openIssues ?? '—'}</div>
                <div className="text-[10px] text-zinc-500 uppercase tracking-wider mt-1.5">GV Issues</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <GitPullRequest size={20} className="text-rose-400" />
              <div>
                <div className="text-lg font-bold text-white leading-none">{data.gitverseActivity?.openPrs ?? '—'}</div>
                <div className="text-[10px] text-zinc-500 uppercase tracking-wider mt-1.5">GV PRs</div>
              </div>
            </div>
            {(data.githubActivity?.lastSync || data.gitverseActivity?.lastSync) && (
              <div className="text-xs font-mono w-full text-center mt-1 text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-red-500 to-amber-400">
                {data.githubActivity?.lastSync && <>composio sync: {String(data.githubActivity.lastSync).replace('T', ' ').slice(0, 16)} UTC</>}
                {data.githubActivity?.lastSync && data.gitverseActivity?.lastSync && ' | '}
                {data.gitverseActivity?.lastSync && <>gitverse stats: {String(data.gitverseActivity.lastSync).replace('T', ' ').slice(0, 16)} UTC</>}
              </div>
            )}
          </div>

          {/* ПРОФИЛЬ */}
          <div className="lg:col-span-4 lg:row-span-2 bg-[#111827]/60 backdrop-blur-xl rounded-[2rem] border border-zinc-800/60 p-8 flex flex-col justify-between group hover:border-cyan-500/30 transition-colors duration-500 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 blur-[50px] rounded-full group-hover:bg-cyan-500/10 transition-colors duration-500"></div>
            <div>
              <h2 className="text-4xl font-bold text-white mb-2 tracking-tight">{data.user.name}</h2>
              <div className="flex items-center gap-2 mb-6">
                <BrainCircuit size={16} className="text-cyan-400" />
                <span className="text-cyan-400 font-medium tracking-wide">{data.user.role}</span>
              </div>
              <div className="space-y-3 relative z-10">
                <div className="text-[10px] uppercase tracking-widest text-zinc-500 font-semibold mb-2">Tech Stack</div>
                {Object.entries(data.techStack || {}).map(([cat, items]) => (
                  <div key={cat}>
                    <div className="text-[10px] uppercase tracking-wider text-zinc-600 font-semibold mb-1.5">{cat}</div>
                    <div className="flex flex-wrap gap-2">
                      {items.map(tech => (
                        <span key={tech} className={`px-3 py-1.5 border rounded-lg text-xs font-medium cursor-default transition-colors ${tech === 'Composio' ? 'bg-indigo-500/10 border-indigo-500/40 text-indigo-300 shadow-[0_0_10px_rgba(99,102,241,0.2)]' : 'bg-zinc-900/80 border-zinc-800 text-zinc-300 hover:border-cyan-500/50 hover:text-cyan-300'}`}>{tech}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-6 pt-6 border-t border-zinc-800/60 flex items-center gap-2 relative z-10">
              <div className={`w-2 h-2 rounded-full ${data.integrations?.some(i => i.status === 'active' || i.status === 'agent') ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-700'}`}></div>
              <span className="text-xs text-zinc-500 font-mono">Ready for Enterprise Integrations</span>
            </div>
          </div>

          <div className="lg:col-span-4 grid grid-cols-2 gap-5">
            <div className="bg-[#111827]/60 backdrop-blur-xl rounded-[2rem] border border-zinc-800/60 p-6 flex flex-col justify-center items-center hover:border-orange-500/30 transition-colors">
              <Flame size={24} className="text-orange-500 mb-2 drop-shadow-[0_0_10px_rgba(249,115,22,0.5)]"/>
              <div className="text-4xl font-bold text-white mb-1">{data.kpi.streak}</div>
              <div className="text-xs text-zinc-500 font-medium uppercase tracking-wider">Day Streak</div>
            </div>
            <div className="bg-[#111827]/60 backdrop-blur-xl rounded-[2rem] border border-zinc-800/60 p-6 flex flex-col justify-center items-center hover:border-indigo-500/30 transition-colors">
              <Cpu size={24} className="text-indigo-400 mb-2 drop-shadow-[0_0_10px_rgba(99,102,241,0.5)]"/>
              <div className="text-4xl font-bold text-white mb-1">{data.kpi.aiScore}</div>
              <div className="text-xs text-zinc-500 font-medium uppercase tracking-wider">AI Score</div>
            </div>
          </div>

          <div className="lg:col-span-4 bg-[#111827]/60 backdrop-blur-xl rounded-[2rem] border border-zinc-800/60 p-6 flex items-center justify-between hover:border-cyan-500/30 transition-colors">
            <div>
              <div className="flex items-center gap-2 text-cyan-400 mb-2"><Zap size={18} className="fill-cyan-400/20"/><span className="font-semibold text-sm">Focus Level</span></div>
              <div className="text-3xl font-bold text-white mb-1">{data.kpi.focusEnergy}%</div>
              <div className="text-xs text-zinc-500">Current productivity</div>
            </div>
            <div className="relative w-28 h-28 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="42" fill="none" stroke="#1f2937" strokeWidth="6" />
                <circle cx="50" cy="50" r="42" fill="none" stroke="#06b6d4" strokeWidth="6" strokeDasharray="264" strokeDashoffset={264 - (264 * data.kpi.focusEnergy) / 100} strokeLinecap="round" className="transition-all duration-1000 ease-out drop-shadow-[0_0_8px_rgba(6,182,212,0.6)]"/>
              </svg>
              <Activity size={24} className="absolute text-cyan-400" />
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#111827]/60 backdrop-blur-xl rounded-[2rem] border border-zinc-800/60 p-6 flex flex-col hover:border-cyan-500/30 transition-colors">
            <div className="flex justify-between items-start mb-6">
              <div><h3 className="font-semibold text-white text-lg">Commit Activity</h3><p className="text-xs text-zinc-500">Last 7 Days (Total: {data.weeklyTotal ?? data.kpi.commits})</p></div>
              <div className="px-3 py-1 bg-cyan-500/10 text-cyan-400 rounded-lg text-xs font-semibold border border-cyan-500/20">Live Feed</div>
            </div>
            <div className="flex-1 flex items-end justify-between px-2 pt-4">
              {data.weeklyActivity.map((item, i) => (
                <div key={i} className="flex flex-col items-center gap-3 w-full group">
                  <div className="w-2.5 h-24 relative flex flex-col justify-end bg-zinc-900 rounded-full overflow-hidden">
                    <div className={`w-full relative z-10 transition-all duration-1000 rounded-full ${item.value === 100 ? 'bg-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.8)]' : 'bg-zinc-600 group-hover:bg-cyan-700'}`} style={{ height: `${item.value}%` }}></div>
                  </div>
                  <span className="text-xs font-medium text-zinc-400">{item.day}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 bg-[#111827]/60 backdrop-blur-xl rounded-[2rem] border border-zinc-800/60 p-6 flex flex-col hover:border-indigo-500/30 transition-colors">
            <h3 className="font-semibold text-white text-lg mb-6 flex items-center gap-2"><Network size={18} className="text-zinc-400"/> Integrations</h3>
            <div className="space-y-4 flex-1">
              {data.integrations.map((app, i) => {
                const icons = { 'Composio Agent': Bot, 'GitHub': Github, 'GitVerse': GitBranch, 'Cloudflare D1': Cloud };
                const Icon = icons[app.name] || Code2;
                return (
                  <div key={i} className="flex items-center justify-between group cursor-default">
                    <div className="flex items-center gap-3">
                      <Icon size={18} className={app.status === 'agent' ? 'text-indigo-400' : app.status === 'active' ? 'text-zinc-400 group-hover:text-cyan-400 transition-colors' : 'text-zinc-700'} />
                      <span className={`font-medium text-sm transition-colors ${app.status === 'agent' ? 'text-indigo-300' : app.status === 'active' ? 'text-zinc-300 group-hover:text-white' : 'text-zinc-600'}`}>{app.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {app.status === 'agent' ? (
                        <span className="text-[9px] uppercase font-bold tracking-wider text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20 shadow-[0_0_8px_rgba(99,102,241,0.3)]">Agent Ready</span>
                      ) : (
                        <>
                          <span className={`text-[10px] ${app.status === 'active' ? 'text-zinc-600' : 'text-zinc-700'}`}>{app.lastSync}</span>
                          <div className={`w-2 h-2 rounded-full ${app.status === 'active' ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-zinc-700'}`}></div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-6 bg-gradient-to-br from-[#111827]/80 to-[#111827]/40 backdrop-blur-xl rounded-[2rem] border border-indigo-500/20 p-6 relative overflow-hidden group">
            <div className="absolute -right-10 -top-10 w-40 h-40 bg-indigo-500/10 blur-[40px] rounded-full pointer-events-none group-hover:bg-indigo-500/20 transition-colors duration-700"></div>
            <div className="flex justify-between items-center mb-6 relative z-10">
               <h2 className="font-semibold text-lg flex items-center gap-2 text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-cyan-400"><BrainCircuit size={20} className="text-indigo-400" /> AI Architect Insights</h2>
            </div>
            <div className="space-y-4 relative z-10">
               {data.aiInsights.map((insight, i) => (
                 <div key={i} className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/50 hover:border-indigo-500/30 transition-colors">
                    <div className="flex items-start gap-4 mb-3">
                      {insight.type === 'warning' ? <AlertCircle size={18} className="text-orange-400 shrink-0 mt-0.5" /> : <CheckCircle2 size={18} className="text-cyan-400 shrink-0 mt-0.5" />}
                      <p className="text-sm text-zinc-300 leading-relaxed">{insight.text}</p>
                    </div>
                    <div className="ml-8 border-t border-zinc-800/50 pt-3">
                      <button onClick={() => handleAutoFix(insight.action)} className="flex items-center gap-2 px-3 py-1.5 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 rounded-lg text-indigo-400 text-xs font-semibold transition-colors group/btn cursor-pointer">
                        <Sparkles size={12} className="group-hover/btn:rotate-12 transition-transform"/> Auto-Fix: {insight.action}
                      </button>
                    </div>
                 </div>
               ))}
            </div>
          </div>

          <div className="lg:col-span-6 bg-[#000000] rounded-[2rem] p-1 border border-zinc-800/80 shadow-2xl flex flex-col relative overflow-hidden h-[640px]">
            <div className="h-10 bg-[#1a1a1a] rounded-t-[1.8rem] flex justify-between items-center px-6 border-b border-zinc-800/50 shrink-0">
              <div className="flex gap-2"><div className="w-3 h-3 rounded-full bg-rose-500/80"></div><div className="w-3 h-3 rounded-full bg-amber-500/80"></div><div className="w-3 h-3 rounded-full bg-emerald-500/80"></div></div>
              <div className="flex items-center gap-2 text-xs text-zinc-500 font-mono"><Terminal size={12}/> composio_agent.log</div>
              <button onClick={openLogsModal} className="flex items-center gap-1.5 px-2.5 py-1 bg-zinc-800/80 hover:bg-cyan-500/20 border border-zinc-700 hover:border-cyan-500/50 rounded-md text-[10px] text-zinc-300 hover:text-cyan-400 font-mono transition-all"><Database size={10} /> View DB Logs</button>
            </div>
            <div className="flex-1 p-5 overflow-y-auto flex flex-col min-h-0">
              <div className="space-y-3 font-mono text-xs sm:text-sm break-words whitespace-pre-wrap">
                {logs.map((task) => (
                  <div key={task.id} className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:gap-3 group animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <span className="text-zinc-600 shrink-0">{task.time || '--:--'}</span>
                    <span className={`shrink-0 ${task.type === 'agent' ? 'text-indigo-400 font-bold' : 'text-cyan-500'}`}>[{String(task.source || 'system').toLowerCase()}]</span>
                    <span className={`group-hover:text-white transition-colors ${task.type === 'agent' ? 'text-indigo-200' : 'text-zinc-300'}`}>{task.text}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-3 pt-4 mt-4 border-t border-zinc-800/80 shrink-0">
                <span className="text-emerald-500 font-mono text-sm font-bold shrink-0">matur74@composio ~ %</span>
                <input type="text" value={terminalInput} onChange={(e) => setTerminalInput(e.target.value)} onKeyDown={handleTerminalSubmit} placeholder="Type @agent command and press Enter..." className="flex-1 bg-transparent border-none outline-none text-cyan-400 placeholder-zinc-700 font-mono text-sm focus:ring-0" />
                <button onClick={() => handleTerminalSubmit({ key: 'Enter' })} className="w-6 h-6 rounded bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-cyan-400 hover:bg-zinc-700 transition-colors shrink-0"><Command size={14} /></button>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}