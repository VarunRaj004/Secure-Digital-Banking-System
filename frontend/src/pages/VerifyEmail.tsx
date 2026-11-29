import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api/client";

export function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [status, setStatus] = useState<"pending" | "success" | "error">("pending");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      return;
    }
    api
      .verifyEmail(token)
      .then(() => setStatus("success"))
      .catch(() => setStatus("error"));
  }, [token]);

  return (
    <div className="auth-page">
      <h1>Verify email</h1>
      {status === "pending" && <p>Verifying…</p>}
      {status === "success" && <p>Your email is verified.</p>}
      {status === "error" && <p className="error">This verification link is invalid or has expired.</p>}
      <p>
        <Link to="/login">Back to log in</Link>
      </p>
    </div>
  );
}
