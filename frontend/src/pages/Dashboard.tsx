import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Account, Transaction } from "../api/client";
import { useAuth } from "../auth/AuthContext";

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function Dashboard() {
  const { token, role, logout } = useAuth();
  const navigate = useNavigate();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [transferFrom, setTransferFrom] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [transferAmount, setTransferAmount] = useState("");

  const [depositAccountId, setDepositAccountId] = useState("");
  const [depositAmount, setDepositAmount] = useState("");

  const [withdrawAccountId, setWithdrawAccountId] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");

  // Shared across the three money-moving forms: disabling the buttons
  // while a request is in flight stops a double-click from firing two
  // overlapping submissions in the first place (the idempotency key
  // below is the backstop if a network retry happens anyway).
  const [submitting, setSubmitting] = useState(false);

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
    const [accs, txnPage] = await Promise.all([api.listAccounts(token), api.listTransfers(token)]);
    setAccounts(accs);
    setTransactions(txnPage.items);
    setNextCursor(txnPage.nextCursor);
    // The from/withdraw pickers default to the first account once we
    // have any, so the form isn't left pointing at nothing.
    setTransferFrom((prev) => prev || accs[0]?.id || "");
    setWithdrawAccountId((prev) => prev || accs[0]?.id || "");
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
      await api.createAccount(token);
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) setError("Could not open account.");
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

  function describeMoneyMovementError(err: ApiError): string {
    if (err.status === 422) return "Insufficient funds.";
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
        <button onClick={handleOpenAccount}>Open new account</button>
        <ul className="accounts-list">
          {accounts.map((a) => (
            <li key={a.id}>
              <code>{a.id}</code> — {formatCents(a.balanceCents)} {a.currency}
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
              {accounts.map((a) => (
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
              placeholder="Recipient's account id — can be anyone's"
              required
            />
          </label>
          <label>
            Amount (USD)
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              required
            />
          </label>
          <button type="submit" disabled={accounts.length === 0 || submitting}>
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
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Amount (USD)
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              required
            />
          </label>
          <button type="submit" disabled={accounts.length === 0 || submitting}>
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
              Amount (USD)
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                required
              />
            </label>
            <button type="submit" disabled={submitting}>Deposit</button>
          </form>
        </section>
      )}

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
