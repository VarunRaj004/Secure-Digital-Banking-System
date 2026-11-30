import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/ui/Alert";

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
    <AuthLayout title="Verify email">
      {status === "pending" && <p className="text-sm text-muted-foreground">Verifying…</p>}
      {status === "success" && <Alert variant="success">Your email is verified.</Alert>}
      {status === "error" && (
        <Alert variant="destructive">This verification link is invalid or has expired.</Alert>
      )}
      <Link to="/login" className="text-center text-sm font-medium text-primary hover:underline">
        Back to log in
      </Link>
    </AuthLayout>
  );
}
