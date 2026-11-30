import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ScrollText, UserCog } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { AuditEntry, Role } from "../api/client";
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

export function Admin() {
  const { token, logout } = useAuth();
  const navigate = useNavigate();

  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [auditNextCursor, setAuditNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<Role>("teller");

  function handleAuthError(err: unknown): boolean {
    if (err instanceof ApiError && err.status === 401) {
      logout();
      navigate("/login");
      return true;
    }
    return false;
  }

  async function refreshAuditLog() {
    if (!token) return;
    const page = await api.listAuditLog(token);
    setAuditLog(page.items);
    setAuditNextCursor(page.nextCursor);
  }

  async function handleLoadMoreAuditLog() {
    if (!token || !auditNextCursor) return;
    try {
      const page = await api.listAuditLog(token, auditNextCursor);
      setAuditLog((prev) => [...prev, ...page.items]);
      setAuditNextCursor(page.nextCursor);
    } catch (err) {
      if (!handleAuthError(err)) setError("Could not load more of the audit log.");
    }
  }

  useEffect(() => {
    if (!token) {
      navigate("/login");
      return;
    }
    refreshAuditLog().catch((err) => {
      // A 403 here just means this logged-in user isn't an admin — the
      // backend is the real gate; this page only hides itself to match.
      if (!handleAuthError(err) && !(err instanceof ApiError && err.status === 403)) {
        setError("Could not load the audit log.");
      }
    });
  }, [token]);

  async function handlePromote(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setMessage(null);
    try {
      const user = await api.promoteUser(token, userId, role);
      setMessage(`${user.email} is now ${user.role}.`);
      setUserId("");
      await refreshAuditLog();
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err instanceof ApiError && err.status === 404 ? "No user with that id." : "Promotion failed.");
      }
    }
  }

  return (
    <AppShell>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="text-sm text-muted-foreground">Role management and the system's audit trail.</p>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      <section>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserCog className="h-4 w-4" />
              Promote a user
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePromote} className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <Label className="flex-1">
                User id
                <Input value={userId} onChange={(e) => setUserId(e.target.value)} required />
              </Label>
              <Label className="sm:w-40">
                Role
                <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                  <option value="customer">customer</option>
                  <option value="teller">teller</option>
                  <option value="admin">admin</option>
                </Select>
              </Label>
              <Button type="submit">Promote</Button>
            </form>
          </CardContent>
        </Card>
      </section>

      <section>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ScrollText className="h-4 w-4" />
              Audit log
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead>On</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditLog.length === 0 && <TableEmpty colSpan={5}>No audit entries yet.</TableEmpty>}
                {auditLog.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(entry.createdAt).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{entry.action}</Badge>
                    </TableCell>
                    <TableCell>{entry.actorId && <code className="text-xs">{entry.actorId.slice(0, 8)}</code>}</TableCell>
                    <TableCell>{entry.target && <code className="text-xs">{entry.target.slice(0, 8)}</code>}</TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                      {entry.details && JSON.stringify(entry.details)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {auditNextCursor && (
              <Button variant="outline" onClick={handleLoadMoreAuditLog} className="self-start">
                Load more
              </Button>
            )}
          </CardContent>
        </Card>
      </section>
    </AppShell>
  );
}
