import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { ApiError, DEMO, DEMO_ME, api, setCsrf, type Me } from "./api";

type Ctx = { me: Me | null; loading: boolean; can: (p: string) => boolean; login: (email: string, password: string) => Promise<void>; logout: () => Promise<void> };
const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children, initial }: { children: ReactNode; initial?: Me | null }) {
  const [me, setMe] = useState<Me | null>(initial ?? (DEMO ? DEMO_ME : null));
  const [loading, setLoading] = useState(initial === undefined && !DEMO);

  useEffect(() => {
    if (initial !== undefined || DEMO) return;
    api<Me>("GET", "/auth/me").then((m) => { setCsrf(m.csrfToken); setMe(m); })
      .catch((e) => { if (!(e instanceof ApiError && e.status === 401)) console.error("session check failed"); })
      .finally(() => setLoading(false));
  }, [initial]);

  const login = useCallback(async (email: string, password: string) => {
    await api("POST", "/auth/login", { email, password });
    const m = await api<Me>("GET", "/auth/me");
    setCsrf(m.csrfToken); setMe(m);
  }, []);
  const logout = useCallback(async () => { await api("POST", "/auth/logout").catch(() => undefined); setCsrf(null); setMe(null); }, []);
  const can = useCallback((p: string) => !!me?.permissions.includes(p), [me]);
  return <AuthCtx.Provider value={{ me, loading, can, login, logout }}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error("AuthProvider missing");
  return c;
}
