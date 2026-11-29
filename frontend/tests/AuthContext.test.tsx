import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "../src/auth/AuthContext";
import { api } from "../src/api/client";

vi.mock("../src/api/client", () => ({
  api: {
    refresh: vi.fn(),
    logout: vi.fn(),
  },
}));

function makeToken(role: string, sub: string): string {
  const header = btoa(JSON.stringify({ alg: "none" }));
  const payload = btoa(JSON.stringify({ role, sub }));
  return `${header}.${payload}.signature`;
}

function Probe() {
  const { token, role, isRestoring, logout } = useAuth();
  return (
    <div>
      <span data-testid="restoring">{String(isRestoring)}</span>
      <span data-testid="role">{role ?? "none"}</span>
      <span data-testid="hasToken">{String(!!token)}</span>
      <button onClick={logout}>logout</button>
    </div>
  );
}

describe("AuthProvider", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("starts in isRestoring and resolves to logged-out when refresh fails", async () => {
    vi.mocked(api.refresh).mockResolvedValue(null);
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    expect(screen.getByTestId("restoring").textContent).toBe("true");
    await waitFor(() => expect(screen.getByTestId("restoring").textContent).toBe("false"));
    expect(screen.getByTestId("hasToken").textContent).toBe("false");
  });

  it("silently restores a session when the refresh cookie is valid", async () => {
    vi.mocked(api.refresh).mockResolvedValue(makeToken("admin", "user-1"));
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId("restoring").textContent).toBe("false"));
    expect(screen.getByTestId("hasToken").textContent).toBe("true");
    expect(screen.getByTestId("role").textContent).toBe("admin");
  });

  it("logout clears local state even if the backend call fails", async () => {
    vi.mocked(api.refresh).mockResolvedValue(makeToken("customer", "user-2"));
    vi.mocked(api.logout).mockRejectedValue(new Error("network down"));

    const { getByText } = render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("restoring").textContent).toBe("false"));
    expect(screen.getByTestId("hasToken").textContent).toBe("true");

    getByText("logout").click();
    await waitFor(() => expect(screen.getByTestId("hasToken").textContent).toBe("false"));
    expect(api.logout).toHaveBeenCalled();
  });
});
