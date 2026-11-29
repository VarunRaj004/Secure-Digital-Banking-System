import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // The backend always returns the same response whether or not the
    // email exists, specifically so this page can't be used to find
    // out which emails are registered — so there's no error branch
    // here worth showing differently.
    await api.requestPasswordReset(email).catch(() => {});
    setSubmitted(true);
  }

  return (
    <div className="auth-page">
      <h1>Forgot password</h1>
      {submitted ? (
        <p>If that email is registered, a reset link is on its way.</p>
      ) : (
        <form onSubmit={handleSubmit}>
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <button type="submit">Send reset link</button>
        </form>
      )}
      <p>
        <Link to="/login">Back to log in</Link>
      </p>
    </div>
  );
}
