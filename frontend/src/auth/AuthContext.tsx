import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

type Role = "customer" | "teller" | "admin";

interface AuthState {
  token: string | null;
  role: Role | null;
  userId: string | null;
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

  const value = useMemo<AuthState>(
    () => ({
      token,
      role: claims?.role ?? null,
      userId: claims?.userId ?? null,
      setToken: (newToken: string) => {
        setTokenState(newToken);
        setClaims(decodeRoleAndId(newToken));
      },
      logout: () => {
        setTokenState(null);
        setClaims(null);
      },
    }),
    [token, claims]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
