import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, token } from './api.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [meta, setMeta] = useState(null);
  const [ready, setReady] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const [ay, setAy] = useState(null);

  const loadMeta = useCallback(async () => {
    const m = await api.get('/meta');
    setMeta(m);
    setAy((cur) => cur || m.settings.active_academic_year);
    return m;
  }, []);

  useEffect(() => {
    (async () => {
      if (token.get()) {
        try {
          const { user } = await api.get('/auth/me');
          setUser(user);
          await loadMeta();
        } catch { token.set(null); }
      }
      setReady(true);
    })();
    const onLogout = () => { setUser(null); setMeta(null); };
    window.addEventListener('ewmp:logout', onLogout);
    return () => window.removeEventListener('ewmp:logout', onLogout);
  }, [loadMeta]);

  const login = async (email, password) => {
    const r = await api.post('/auth/login', { email, password });
    token.set(r.token);
    setUser(r.user);
    setAy(null);
    await loadMeta();
    return r.user;
  };
  const logout = () => { token.set(null); setUser(null); setMeta(null); setAy(null); };

  const toast = useCallback((msg, kind = 'ok') => {
    setToastMsg({ msg, kind });
    clearTimeout(window.__ewmpToast);
    window.__ewmpToast = setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const ruleFor = (category, sub) => meta?.rules.find((r) => r.category === category && r.sub_category === sub) || null;
  const catLabel = (name) => meta?.categories.find((c) => c.name === name)?.label || name?.replace(/_/g, ' ');

  return (
    <Ctx.Provider value={{ user, setUser, meta, loadMeta, ready, login, logout, toast, ay, setAy, ruleFor, catLabel }}>
      {children}
      {toastMsg && <div className={`toast ${toastMsg.kind === 'bad' ? 'bad' : ''}`} role="status">{toastMsg.msg}</div>}
    </Ctx.Provider>
  );
}

/** Ask every page on screen to fetch its data again, e.g. when a new notification shows that a form changed. */
export const refreshData = () => window.dispatchEvent(new Event('ewmp:refresh'));

/** Small data-loading hook: const { data, error, reload, setData } = useLoad(() => api.get(...), [deps]) */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0); // only the newest request may update the page
  const lastQuiet = useRef(0);
  const load = useCallback(async ({ quiet = false } = {}) => {
    const mine = ++seq.current;
    if (!quiet) setState((s) => ({ ...s, loading: true }));
    try {
      const data = await fn();
      if (mine === seq.current) setState({ data, error: null, loading: false });
    } catch (e) {
      // A failed background refresh keeps what is already on screen.
      if (mine === seq.current && !quiet) setState({ data: null, error: e.message, loading: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  // Refresh quietly when something may have changed elsewhere: a new notification arrived (refreshData)
  // or the user came back to this tab or window. The page keeps showing its data while it refreshes.
  useEffect(() => {
    const quiet = () => {
      if (Date.now() - lastQuiet.current < 2000) return;
      lastQuiet.current = Date.now();
      load({ quiet: true });
    };
    const onVisible = () => { if (document.visibilityState === 'visible') quiet(); };
    window.addEventListener('ewmp:refresh', quiet);
    window.addEventListener('focus', quiet);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('ewmp:refresh', quiet);
      window.removeEventListener('focus', quiet);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);
  return { ...state, reload: load, setData: (d) => { seq.current++; setState((s) => ({ ...s, data: d })); } };
}
