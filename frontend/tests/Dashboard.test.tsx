import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "../src/auth/AuthContext";
import { api, ApiError } from "../src/api/client";
import { Dashboard } from "../src/pages/Dashboard";

// Mirrors App.tsx's RequireAuth: Dashboard itself assumes it's only
// ever mounted once the mount-time silent-refresh attempt (isRestoring)
// has resolved — that gating normally comes from the router wrapper,
// which this test doesn't otherwise exercise.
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
      listAccounts: vi.fn(),
      listTransfers: vi.fn(),
      createAccount: vi.fn(),
      closeAccount: vi.fn(),
      downloadStatementPdf: vi.fn().mockResolvedValue(undefined),
      transfer: vi.fn(),
      deposit: vi.fn(),
      withdraw: vi.fn(),
      // Defaulted here (not per-test) since every render calls this as
      // part of refresh(); most tests don't care about schedules.
      listScheduledTransfers: vi.fn().mockResolvedValue([]),
      createScheduledTransfer: vi.fn(),
      cancelScheduledTransfer: vi.fn(),
    },
  };
});

function makeToken(role: string): string {
  return `${btoa(JSON.stringify({ alg: "none" }))}.${btoa(JSON.stringify({ role, sub: "user-1" }))}.sig`;
}

function renderDashboard(role: "customer" | "teller" | "admin" = "customer") {
  vi.mocked(api.refresh).mockResolvedValue(makeToken(role));
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route
            path="/dashboard"
            element={
              <Gate>
                <Dashboard />
              </Gate>
            }
          />
          <Route path="/login" element={<div>login page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

const oneAccount = [
  { id: "11111111-aaaa-bbbb-cccc-dddddddddddd", ownerId: "user-1", balanceCents: 5000, currency: "USD" as const, closedAt: null },
];
const emptyPage = { items: [], nextCursor: null };

// "$50.00" also appears inside the transfer/withdraw <select> options,
// so scoping to the accounts list specifically avoids an ambiguous
// multiple-match error from a plain screen.getByText.
function accountsList() {
  return screen.getByText("Your accounts").closest("section")!;
}

describe("Dashboard", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders the caller's accounts after the silent session restore resolves", async () => {
    vi.mocked(api.listAccounts).mockResolvedValue(oneAccount);
    vi.mocked(api.listTransfers).mockResolvedValue(emptyPage);
    renderDashboard("customer");

    await waitFor(() => expect(within(accountsList()).getByText(/\$50\.00/)).toBeInTheDocument());
    expect(within(accountsList()).getByText(/11111111-aaaa-bbbb-cccc-dddddddddddd/)).toBeInTheDocument();
  });

  it("hides the staff-only deposit section for a customer", async () => {
    vi.mocked(api.listAccounts).mockResolvedValue(oneAccount);
    vi.mocked(api.listTransfers).mockResolvedValue(emptyPage);
    renderDashboard("customer");

    await waitFor(() => expect(within(accountsList()).getByText(/\$50\.00/)).toBeInTheDocument());
    expect(screen.queryByText("Deposit (staff only)")).not.toBeInTheDocument();
  });

  it("shows the staff-only deposit section for a teller", async () => {
    vi.mocked(api.listAccounts).mockResolvedValue(oneAccount);
    vi.mocked(api.listTransfers).mockResolvedValue(emptyPage);
    renderDashboard("teller");

    await waitFor(() => expect(screen.getByText("Deposit (staff only)")).toBeInTheDocument());
  });

  it("submits a withdrawal with an idempotency key and refreshes the balance", async () => {
    vi.mocked(api.listAccounts).mockResolvedValue(oneAccount);
    vi.mocked(api.listTransfers).mockResolvedValue(emptyPage);
    vi.mocked(api.withdraw).mockResolvedValue({
      id: "txn-1",
      type: "withdrawal",
      fromAccountId: oneAccount[0].id,
      toAccountId: null,
      amountCents: 1000,
      actorId: "user-1",
      createdAt: new Date().toISOString(),
    });
    renderDashboard("customer");
    await waitFor(() => expect(within(accountsList()).getByText(/\$50\.00/)).toBeInTheDocument());

    const user = userEvent.setup();
    const withdrawSection = screen.getByText("Withdraw from your account").closest("section")!;
    await user.type(within(withdrawSection).getByLabelText(/Amount/), "10");
    await user.click(within(withdrawSection).getByRole("button", { name: "Withdraw" }));

    await waitFor(() => expect(api.withdraw).toHaveBeenCalledTimes(1));
    const [, accountId, amountCents, idempotencyKey] = vi.mocked(api.withdraw).mock.calls[0];
    expect(accountId).toBe(oneAccount[0].id);
    expect(amountCents).toBe(1000);
    expect(typeof idempotencyKey).toBe("string");
    expect(idempotencyKey.length).toBeGreaterThan(10);
    await waitFor(() => expect(screen.getByText("Withdrawal complete.")).toBeInTheDocument());
  });

  it("shows a Load more button only when there is a next page, and fetches it", async () => {
    vi.mocked(api.listAccounts).mockResolvedValue(oneAccount);
    vi.mocked(api.listTransfers).mockResolvedValueOnce({
      items: [
        {
          id: "t1",
          type: "deposit",
          fromAccountId: null,
          toAccountId: oneAccount[0].id,
          amountCents: 100,
          actorId: "user-1",
          createdAt: new Date().toISOString(),
        },
      ],
      nextCursor: "cursor-1",
    });
    renderDashboard("customer");

    const loadMore = await screen.findByRole("button", { name: "Load more" });
    vi.mocked(api.listTransfers).mockResolvedValueOnce(emptyPage);
    const user = userEvent.setup();
    await user.click(loadMore);

    await waitFor(() => expect(api.listTransfers).toHaveBeenCalledWith(expect.any(String), "cursor-1"));
  });

  it("logs out and redirects to /login on a 401 from the API", async () => {
    vi.mocked(api.listAccounts).mockRejectedValue(new ApiError(401, "expired"));
    vi.mocked(api.listTransfers).mockResolvedValue(emptyPage);
    renderDashboard("customer");

    await waitFor(() => expect(screen.getByText("login page")).toBeInTheDocument());
  });
});
