import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "../src/auth/AuthContext";
import { api, ApiError } from "../src/api/client";
import { Admin } from "../src/pages/Admin";

// See the matching comment in Dashboard.test.tsx — Admin assumes it's
// only mounted once the mount-time silent-refresh attempt has resolved,
// which normally comes from App.tsx's RequireAdmin wrapper.
function Gate({ children }: { children: React.ReactNode }) {
  const { isRestoring } = useAuth();
  return isRestoring ? null : <>{children}</>;
}

vi.mock("../src/api/client", async () => {
  const actual = await vi.importActual<typeof import("../src/api/client")>("../src/api/client");
  return {
    ...actual,
    api: {
      refresh: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
      listAuditLog: vi.fn(),
      promoteUser: vi.fn(),
    },
  };
});

function makeToken(role: string): string {
  return `${btoa(JSON.stringify({ alg: "none" }))}.${btoa(JSON.stringify({ role, sub: "admin-1" }))}.sig`;
}

function renderAdmin() {
  vi.mocked(api.refresh).mockResolvedValue(makeToken("admin"));
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route
            path="/admin"
            element={
              <Gate>
                <Admin />
              </Gate>
            }
          />
          <Route path="/dashboard" element={<div>dashboard page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

const emptyPage = { items: [], nextCursor: null };

describe("Admin page", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("loads and renders the audit log", async () => {
    vi.mocked(api.listAuditLog).mockResolvedValue({
      items: [
        {
          id: "e1",
          actorId: "user-2",
          action: "login_success",
          target: null,
          details: null,
          createdAt: new Date().toISOString(),
        },
      ],
      nextCursor: null,
    });
    renderAdmin();

    await waitFor(() => expect(screen.getByText("login_success")).toBeInTheDocument());
  });

  it("promotes a user and refreshes the audit log", async () => {
    vi.mocked(api.listAuditLog).mockResolvedValue(emptyPage);
    vi.mocked(api.promoteUser).mockResolvedValue({ id: "user-2", email: "bob@example.com", role: "teller" });
    renderAdmin();
    await waitFor(() => expect(api.listAuditLog).toHaveBeenCalledTimes(1));

    const user = userEvent.setup();
    await user.type(screen.getByLabelText("User id"), "user-2");
    await user.selectOptions(screen.getByLabelText("Role"), "teller");
    await user.click(screen.getByRole("button", { name: "Promote" }));

    await waitFor(() => expect(screen.getByText("bob@example.com is now teller.")).toBeInTheDocument());
    expect(api.promoteUser).toHaveBeenCalledWith(expect.any(String), "user-2", "teller");
    // The audit log refetches after a successful promotion.
    expect(api.listAuditLog).toHaveBeenCalledTimes(2);
  });

  it("shows an error, not a crash, when promoting an unknown user id", async () => {
    vi.mocked(api.listAuditLog).mockResolvedValue(emptyPage);
    vi.mocked(api.promoteUser).mockRejectedValue(new ApiError(404, "Not found"));
    renderAdmin();
    await waitFor(() => expect(api.listAuditLog).toHaveBeenCalledTimes(1));

    const user = userEvent.setup();
    await user.type(screen.getByLabelText("User id"), "no-such-user");
    await user.click(screen.getByRole("button", { name: "Promote" }));

    await waitFor(() => expect(screen.getByText("No user with that id.")).toBeInTheDocument());
  });

  it("shows a Load more button for the audit log when a next page exists", async () => {
    vi.mocked(api.listAuditLog).mockResolvedValue({
      items: [
        { id: "e1", actorId: null, action: "register", target: null, details: null, createdAt: new Date().toISOString() },
      ],
      nextCursor: "cursor-1",
    });
    renderAdmin();

    await screen.findByRole("button", { name: "Load more" });
  });
});
