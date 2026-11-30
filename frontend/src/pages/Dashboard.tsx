import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpToLine,
  CalendarClock,
  Download,
  History,
  Wallet,
  X,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type { Account, Currency, Recurrence, ScheduledTransfer, Transaction } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { AppShell } from "../components/AppShell";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Select } from "../components/ui/Select";
import { Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from "../components/ui/Table";

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

const CURRENCIES: Currency[] = ["USD", "EUR", "GBP", "JPY"];

const transactionBadgeVariant = { deposit: "success", withdrawal: "warning", transfer: "info" } as const;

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
        setError(
          err instanceof ApiError && err.status === 422 ? "Only a zero-balance account can be closed." : "Could not close account."
        );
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
    <AppShell>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Accounts, transfers, and scheduled payments.</p>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      <section>
        <Card>
          <CardHeader className="flex-col items-stretch gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Your accounts</CardTitle>
            <div className="flex items-center gap-2">
              <Select
                className="w-20 sm:w-24"
                value={newAccountCurrency}
                onChange={(e) => setNewAccountCurrency(e.target.value as Currency)}
                aria-label="Currency for new account"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
              <Button size="sm" onClick={handleOpenAccount}>
                Open new account
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {accounts.map((a) => (
                <div key={a.id} className="flex flex-col gap-2 rounded-md border border-border p-4">
                  <div className="flex items-center justify-between">
                    <Wallet className="h-4 w-4 text-muted-foreground" />
                    {a.closedAt ? (
                      <Badge variant="outline">closed</Badge>
                    ) : (
                      <Badge variant="secondary">{a.currency}</Badge>
                    )}
                  </div>
                  <div className="text-2xl font-semibold tabular-nums">{formatCents(a.balanceCents)}</div>
                  <code className="truncate text-xs text-muted-foreground">{a.id}</code>
                  {!a.closedAt && (
                    <div className="mt-1 flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => handleDownloadStatement(a.id)}>
                        <Download className="h-3.5 w-3.5" />
                        Statement
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleCloseAccount(a.id)}
                        disabled={a.balanceCents !== 0}
                      >
                        Close
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              {accounts.length === 0 && (
                <p className="text-sm text-muted-foreground">No accounts yet — open one above.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4" />
                Transfer between accounts
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleTransfer} className="flex flex-col gap-4">
                <Label>
                  From (one of your accounts)
                  <Select value={transferFrom} onChange={(e) => setTransferFrom(e.target.value)} required>
                    <option value="" disabled>
                      Select an account
                    </option>
                    {openAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {accountLabel(a)}
                      </option>
                    ))}
                  </Select>
                </Label>
                <Label>
                  To account id
                  <Input
                    value={transferTo}
                    onChange={(e) => setTransferTo(e.target.value)}
                    placeholder="Recipient's account id — same currency"
                    required
                  />
                </Label>
                <Label>
                  Amount
                  <Input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    required
                  />
                </Label>
                <Button type="submit" disabled={openAccounts.length === 0 || submitting}>
                  Transfer
                </Button>
              </form>
            </CardContent>
          </Card>
        </section>

        <section>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowDownToLine className="h-4 w-4" />
                Withdraw from your account
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleWithdraw} className="flex flex-col gap-4">
                <Label>
                  Account
                  <Select value={withdrawAccountId} onChange={(e) => setWithdrawAccountId(e.target.value)} required>
                    <option value="" disabled>
                      Select an account
                    </option>
                    {openAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {accountLabel(a)}
                      </option>
                    ))}
                  </Select>
                </Label>
                <Label>
                  Amount
                  <Input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    required
                  />
                </Label>
                <Button type="submit" disabled={openAccounts.length === 0 || submitting}>
                  Withdraw
                </Button>
              </form>
            </CardContent>
          </Card>
        </section>

        {(role === "teller" || role === "admin") && (
          <section>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ArrowUpToLine className="h-4 w-4" />
                  Deposit (staff only)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleDeposit} className="flex flex-col gap-4">
                  <Label>
                    Account id
                    <Input
                      value={depositAccountId}
                      onChange={(e) => setDepositAccountId(e.target.value)}
                      placeholder="Customer's account id"
                      required
                    />
                  </Label>
                  <Label>
                    Amount
                    <Input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      required
                    />
                  </Label>
                  <Button type="submit" disabled={submitting}>
                    Deposit
                  </Button>
                </form>
              </CardContent>
            </Card>
          </section>
        )}
      </div>

      <section>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4" />
              Scheduled transfers
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <form onSubmit={handleCreateSchedule} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
              <Label>
                From
                <Select value={scheduleFrom} onChange={(e) => setScheduleFrom(e.target.value)} required>
                  <option value="" disabled>
                    Select an account
                  </option>
                  {openAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {accountLabel(a)}
                    </option>
                  ))}
                </Select>
              </Label>
              <Label>
                To account id
                <Input value={scheduleTo} onChange={(e) => setScheduleTo(e.target.value)} required />
              </Label>
              <Label>
                Amount
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={scheduleAmount}
                  onChange={(e) => setScheduleAmount(e.target.value)}
                  required
                />
              </Label>
              <Label>
                Repeats
                <Select
                  value={scheduleRecurrence}
                  onChange={(e) => setScheduleRecurrence(e.target.value as Recurrence)}
                >
                  <option value="once">Once (next poll)</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </Select>
              </Label>
              <Button type="submit" disabled={openAccounts.length === 0 || submitting}>
                Schedule
              </Button>
            </form>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Recurrence</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Next run</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {schedules.length === 0 && <TableEmpty colSpan={7}>No scheduled transfers.</TableEmpty>}
                {schedules.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="capitalize">{s.recurrence}</TableCell>
                    <TableCell className="tabular-nums">{formatCents(s.amountCents)}</TableCell>
                    <TableCell>
                      <code className="text-xs">{s.fromAccountId.slice(0, 8)}</code>
                    </TableCell>
                    <TableCell>
                      <code className="text-xs">{s.toAccountId.slice(0, 8)}</code>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(s.nextRunAt).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant={s.active ? "success" : "outline"}>{s.active ? "active" : "inactive"}</Badge>
                      {s.lastError && <p className="mt-1 text-xs text-destructive">{s.lastError}</p>}
                    </TableCell>
                    <TableCell>
                      {s.active && (
                        <Button variant="ghost" size="icon" onClick={() => handleCancelSchedule(s.id)}>
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      <section>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-4 w-4" />
              Transaction history
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.length === 0 && <TableEmpty colSpan={5}>No transactions yet.</TableEmpty>}
                {transactions.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(t.createdAt).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant={transactionBadgeVariant[t.type]}>{t.type}</Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">{formatCents(t.amountCents)}</TableCell>
                    <TableCell>{t.fromAccountId && <code className="text-xs">{t.fromAccountId.slice(0, 8)}</code>}</TableCell>
                    <TableCell>{t.toAccountId && <code className="text-xs">{t.toAccountId.slice(0, 8)}</code>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {nextCursor && (
              <Button variant="outline" onClick={handleLoadMore} className="self-start">
                Load more
              </Button>
            )}
          </CardContent>
        </Card>
      </section>
    </AppShell>
  );
}
