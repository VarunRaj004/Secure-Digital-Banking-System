import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api } from "../api/client";

type Role = "customer" | "teller" | "admin";

interface AuthState {
  token: string | null;
  role: Role | null;
  userId: string | null;
  // True only while the mount-time silent-refresh attempt is in
  // flight. Callers (the router guards) should treat this as "don't
  // know yet" rather than "logged out" — otherwise a page reload would
  // flash the login page before the refresh cookie gets a chance to
  // restore the session.
  isRestoring: boolean;
  setToken: (token: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

// Decoding only reads the claims for display — it does not verify the
// signature. That's fine here because the server independently verifies
// every token on every request; this is never used to make a security
// decision on its own.
function decodeRoleAndId(token: string): { role: Role; userId: string } | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return { role: payload.role, userId: payload.sub };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [claims, setClaims] = useState<{ role: Role; userId: string } | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);

  function applyToken(newToken: string) {
    setTokenState(newToken);
    setClaims(decodeRoleAndId(newToken));
  }

  // Runs once, on first mount (a fresh page load or hard reload) — the
  // in-memory access token is gone, but the httpOnly refresh cookie
  // survives a reload, so this silently restores the session instead
  // of forcing a fresh login every time the tab is reloaded.
  //
  // The ref guard matters here specifically because the refresh token
  // rotates on every use: React's StrictMode intentionally double-
  // invokes effects in development to surface exactly this kind of
  // bug, and without the guard the second call legitimately gets
  // rejected (the first call already rotated the cookie out from under
  // it) — which looked like a broken refresh endpoint, not a double
  // fetch, until caught here.
  const hasAttemptedRestore = useRef(false);
  useEffect(() => {
    if (hasAttemptedRestore.current) return;
    hasAttemptedRestore.current = true;
    api
      .refresh()
      .then((newToken) => {
        if (newToken) applyToken(newToken);
      })
      .finally(() => setIsRestoring(false));
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      token,
      role: claims?.role ?? null,
      userId: claims?.userId ?? null,
      isRestoring,
      setToken: applyToken,
      logout: () => {
        setTokenState(null);
        setClaims(null);
        // Best-effort: the user is logged out locally either way: this
        // just also revokes the refresh token server-side so the
        // cookie (if somehow retained) can't mint a new session later.
        api.logout().catch(() => {});
      },
    }),
    [token, claims, isRestoring]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
