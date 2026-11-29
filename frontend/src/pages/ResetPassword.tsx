import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";

export function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.confirmPasswordReset(token, newPassword);
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 400
          ? "This reset link is invalid or has expired."
          : "Something went wrong."
      );
    }
  }

  if (!token) {
    return (
      <div className="auth-page">
        <h1>Reset password</h1>
        <p className="error">No reset token in the link. Request a new one.</p>
        <Link to="/forgot-password">Request a reset link</Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="auth-page">
        <h1>Password reset</h1>
        <p>Your password has been changed. All existing sessions were logged out.</p>
        <button onClick={() => navigate("/login")}>Log in</button>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <h1>Reset password</h1>
      <form onSubmit={handleSubmit}>
        <label>
          New password
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={8}
            required
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit">Reset password</button>
      </form>
    </div>
  );
}
