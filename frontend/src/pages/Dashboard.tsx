import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Account, Currency, Recurrence, ScheduledTransfer, Transaction } from "../api/client";
import { useAuth } from "../auth/AuthContext";

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

const CURRENCIES: Currency[] = ["USD", "EUR", "GBP", "JPY"];

export function Dashboard() {
  const { token, role, logout } = useAuth();
  const navigate = useNavigate();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [schedules, setSchedules] = useState<ScheduledTransfer[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newAccountCurrency, setNewAccountCurrency] = useState<Currency>("USD");

  const [transferFrom, setTransferFrom] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [transferAmount, setTransferAmount] = useState("");

  const [depositAccountId, setDepositAccountId] = useState("");
  const [depositAmount, setDepositAmount] = useState("");

  const [withdrawAccountId, setWithdrawAccountId] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");

  const [scheduleFrom, setScheduleFrom] = useState("");
  const [scheduleTo, setScheduleTo] = useState("");
  const [scheduleAmount, setScheduleAmount] = useState("");
  const [scheduleRecurrence, setScheduleRecurrence] = useState<Recurrence>("once");

  // Shared across the money-moving forms: disabling the buttons while a
  // request is in flight stops a double-click from firing two
  // overlapping submissions in the first place (the idempotency key
  // below is the backstop if a network retry happens anyway).
  const [submitting, setSubmitting] = useState(false);

  const openAccounts = accounts.filter((a) => !a.closedAt);

  // A 401 here means the token expired or was invalidated server-side —
  // in both cases the only correct move is to drop the session and send
  // the user back to log in, not to show them a generic error forever.
  function handleAuthError(err: unknown): boolean {
    if (err instanceof ApiError && err.status === 401) {
      logout();
      navigate("/login");
      return true;
    }
    return false;
  }

  async function refresh() {
    if (!token) return;
    const [accs, txnPage, scheds] = await Promise.all([
      api.listAccounts(token),
      api.listTransfers(token),
      api.listScheduledTransfers(token),
    ]);
    setAccounts(accs);
    setTransactions(txnPage.items);
    setNextCursor(txnPage.nextCursor);
    setSchedules(scheds);
    // The from/withdraw/schedule pickers default to the first open
    // account once we have any, so the form isn't left pointing at
    // nothing or at an unusable closed account.
    const firstOpenId = accs.find((a) => !a.closedAt)?.id ?? "";
    setTransferFrom((prev) => (prev && accs.some((a) => a.id === prev && !a.closedAt) ? prev : firstOpenId));
    setWithdrawAccountId((prev) => (prev && accs.some((a) => a.id === prev && !a.closedAt) ? prev : firstOpenId));
    setScheduleFrom((prev) => (prev && accs.some((a) => a.id === prev && !a.closedAt) ? prev : firstOpenId));
  }

  async function handleLoadMore() {
    if (!token || !nextCursor) return;
    try {
      const page = await api.listTransfers(token, nextCursor);
      setTransactions((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      if (!handleAuthError(err)) setError("Could not load more history.");
    }
  }

  useEffect(() => {
    if (!token) {
      navigate("/login");
      return;
    }
    refresh().catch((err) => {
      if (!handleAuthError(err)) setError("Could not load your data.");
    });
  }, [token]);

  async function handleOpenAccount() {
    if (!token) return;
    setError(null);
    try {
      await api.createAccount(token, newAccountCurrency);
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) setError("Could not open account.");
    }
  }

  async function handleCloseAccount(accountId: string) {
    if (!token) return;
    setError(null);
    setMessage(null);
    try {
      await api.closeAccount(token, accountId);
      setMessage("Account closed.");
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof ApiError && err.status === 422 ? "Only a zero-balance account can be closed." : "Could not close account.");
      }
    }
  }

  async function handleDownloadStatement(accountId: string) {
    if (!token) return;
    setError(null);
    try {
      await api.downloadStatementPdf(token, accountId);
    } catch (err) {
      if (!handleAuthError(err)) setError("Could not download statement.");
    }
  }

  async function handleTransfer(e: FormEvent) {
    e.preventDefault();
    if (!token || submitting) return;
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      await api.transfer(
        token,
        transferFrom,
        transferTo,
        Math.round(Number(transferAmount) * 100),
        crypto.randomUUID()
      );
      setMessage("Transfer complete.");
      setTransferAmount("");
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof ApiError ? describeMoneyMovementError(err) : "Transfer failed.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeposit(e: FormEvent) {
    e.preventDefault();
    if (!token || submitting) return;
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      await api.deposit(token, depositAccountId, Math.round(Number(depositAmount) * 100), crypto.randomUUID());
      setMessage("Deposit complete.");
      setDepositAmount("");
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) setError("Deposit failed. Check the account id and your permissions.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdraw(e: FormEvent) {
    e.preventDefault();
    if (!token || submitting) return;
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      await api.withdraw(token, withdrawAccountId, Math.round(Number(withdrawAmount) * 100), crypto.randomUUID());
      setMessage("Withdrawal complete.");
      setWithdrawAmount("");
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof ApiError ? describeMoneyMovementError(err) : "Withdrawal failed.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateSchedule(e: FormEvent) {
    e.preventDefault();
    if (!token || submitting) return;
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      await api.createScheduledTransfer(
        token,
        scheduleFrom,
        scheduleTo,
        Math.round(Number(scheduleAmount) * 100),
        scheduleRecurrence
      );
      setMessage("Scheduled transfer created.");
      setScheduleAmount("");
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) setError("Could not create the scheduled transfer.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelSchedule(id: string) {
    if (!token) return;
    setError(null);
    try {
      await api.cancelScheduledTransfer(token, id);
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) setError("Could not cancel the scheduled transfer.");
    }
  }

  function describeMoneyMovementError(err: ApiError): string {
    if (err.status === 422) return "Insufficient funds, a closed account, or a currency mismatch.";
    if (err.status === 403) return "That account isn't yours.";
    if (err.status === 404) return "Account not found.";
    return "That didn't go through.";
  }

  function accountLabel(a: Account): string {
    return `${a.id.slice(0, 8)}… — ${formatCents(a.balanceCents)} ${a.currency}`;
  }

  return (
    <div className="dashboard">
      <header>
        <h1>Dashboard</h1>
        <div>
          <span className="role-badge">{role}</span>
          {role === "admin" && <Link to="/admin">Admin</Link>}
          <button onClick={logout}>Log out</button>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}

      <section>
        <h2>Your accounts</h2>
        <label>
          Currency for new account
          <select value={newAccountCurrency} onChange={(e) => setNewAccountCurrency(e.target.value as Currency)}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <button onClick={handleOpenAccount}>Open new account</button>
        <ul className="accounts-list">
          {accounts.map((a) => (
            <li key={a.id}>
              <code>{a.id}</code> — {formatCents(a.balanceCents)} {a.currency}
              {a.closedAt && " (closed)"}
              {!a.closedAt && (
                <>
                  {" "}
                  <button onClick={() => handleDownloadStatement(a.id)}>Statement</button>{" "}
                  <button onClick={() => handleCloseAccount(a.id)} disabled={a.balanceCents !== 0}>
                    Close
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Transfer between accounts</h2>
        <form onSubmit={handleTransfer}>
          <label>
            From (one of your accounts)
            <select value={transferFrom} onChange={(e) => setTransferFrom(e.target.value)} required>
              <option value="" disabled>
                Select an account
              </option>
              {openAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </select>
          </label>
          <label>
            To account id
            <input
              value={transferTo}
              onChange={(e) => setTransferTo(e.target.value)}
              placeholder="Recipient's account id — can be anyone's, same currency"
              required
            />
          </label>
          <label>
            Amount
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              required
            />
          </label>
          <button type="submit" disabled={openAccounts.length === 0 || submitting}>
            Transfer
          </button>
        </form>
      </section>

      <section>
        <h2>Withdraw from your account</h2>
        <form onSubmit={handleWithdraw}>
          <label>
            Account
            <select value={withdrawAccountId} onChange={(e) => setWithdrawAccountId(e.target.value)} required>
              <option value="" disabled>
                Select an account
              </option>
              {openAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Amount
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              required
            />
          </label>
          <button type="submit" disabled={openAccounts.length === 0 || submitting}>
            Withdraw
          </button>
        </form>
      </section>

      {(role === "teller" || role === "admin") && (
        <section>
          <h2>Deposit (staff only)</h2>
          <form onSubmit={handleDeposit}>
            <label>
              Account id
              <input
                value={depositAccountId}
                onChange={(e) => setDepositAccountId(e.target.value)}
                placeholder="Customer's account id"
                required
              />
            </label>
            <label>
              Amount
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                required
              />
            </label>
            <button type="submit" disabled={submitting}>
              Deposit
            </button>
          </form>
        </section>
      )}

      <section>
        <h2>Scheduled transfers</h2>
        <form onSubmit={handleCreateSchedule}>
          <label>
            From (one of your accounts)
            <select value={scheduleFrom} onChange={(e) => setScheduleFrom(e.target.value)} required>
              <option value="" disabled>
                Select an account
              </option>
              {openAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </select>
          </label>
          <label>
            To account id
            <input value={scheduleTo} onChange={(e) => setScheduleTo(e.target.value)} required />
          </label>
          <label>
            Amount
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={scheduleAmount}
              onChange={(e) => setScheduleAmount(e.target.value)}
              required
            />
          </label>
          <label>
            Repeats
            <select value={scheduleRecurrence} onChange={(e) => setScheduleRecurrence(e.target.value as Recurrence)}>
              <option value="once">Once (next poll)</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>
          <button type="submit" disabled={openAccounts.length === 0 || submitting}>
            Schedule
          </button>
        </form>
        <ul className="transactions-list">
          {schedules.map((s) => (
            <li key={s.id}>
              {s.recurrence} — {formatCents(s.amountCents)} from <code>{s.fromAccountId.slice(0, 8)}</code> to{" "}
              <code>{s.toAccountId.slice(0, 8)}</code> — next: {new Date(s.nextRunAt).toLocaleString()} —{" "}
              {s.active ? "active" : "inactive"}
              {s.lastError && ` (last error: ${s.lastError})`}
              {s.active && <button onClick={() => handleCancelSchedule(s.id)}>Cancel</button>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Transaction history</h2>
        <ul className="transactions-list">
          {transactions.map((t) => (
            <li key={t.id}>
              {new Date(t.createdAt).toLocaleString()} — <strong>{t.type}</strong> {formatCents(t.amountCents)}
              {t.fromAccountId && (
                <>
                  {" "}
                  from <code>{t.fromAccountId.slice(0, 8)}</code>
                </>
              )}
              {t.toAccountId && (
                <>
                  {" "}
                  to <code>{t.toAccountId.slice(0, 8)}</code>
                </>
              )}
            </li>
          ))}
        </ul>
        {nextCursor && <button onClick={handleLoadMore}>Load more</button>}
      </section>
    </div>
  );
}
