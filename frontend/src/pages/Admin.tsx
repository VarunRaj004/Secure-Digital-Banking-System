import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { AuditEntry, Role } from "../api/client";
import { useAuth } from "../auth/AuthContext";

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
    <div className="dashboard">
      <header>
        <h1>Admin</h1>
        <div>
          <Link to="/dashboard">Back to dashboard</Link>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {message && <p className="success">{message}</p>}

      <section>
        <h2>Promote a user</h2>
        <form onSubmit={handlePromote}>
          <label>
            User id
            <input value={userId} onChange={(e) => setUserId(e.target.value)} required />
          </label>
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="customer">customer</option>
              <option value="teller">teller</option>
              <option value="admin">admin</option>
            </select>
          </label>
          <button type="submit">Promote</button>
        </form>
      </section>

      <section>
        <h2>Audit log</h2>
        <ul className="transactions-list">
          {auditLog.map((entry) => (
            <li key={entry.id}>
              {new Date(entry.createdAt).toLocaleString()} — <strong>{entry.action}</strong>
              {entry.actorId && (
                <>
                  {" "}
                  by <code>{entry.actorId.slice(0, 8)}</code>
                </>
              )}
              {entry.target && (
                <>
                  {" "}
                  on <code>{entry.target.slice(0, 8)}</code>
                </>
              )}
              {entry.details && <> — {JSON.stringify(entry.details)}</>}
            </li>
          ))}
        </ul>
        {auditNextCursor && <button onClick={handleLoadMoreAuditLog}>Load more</button>}
      </section>
    </div>
  );
}
