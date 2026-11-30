import { createContext, useCallback, useContext, useEffect, useState } from 'react';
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

/** Small data-loading hook: const { data, error, reload, setData } = useLoad(() => api.get(...), [deps]) */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try { setState({ data: await fn(), error: null, loading: false }); }
    catch (e) { setState({ data: null, error: e.message, loading: false }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (d) => setState((s) => ({ ...s, data: d })) };
}
