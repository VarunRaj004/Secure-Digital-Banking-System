import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";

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
      <AuthLayout title="Reset password">
        <Alert variant="destructive">No reset token in the link. Request a new one.</Alert>
        <Link to="/forgot-password" className="text-center text-sm font-medium text-primary hover:underline">
          Request a reset link
        </Link>
      </AuthLayout>
    );
  }

  if (done) {
    return (
      <AuthLayout title="Password reset">
        <Alert variant="success">Your password has been changed. All existing sessions were logged out.</Alert>
        <Button onClick={() => navigate("/login")} className="w-full">
          Log in
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Reset password">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Label>
          New password
          <Input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={8}
            required
          />
        </Label>
        {error && <Alert variant="destructive">{error}</Alert>}
        <Button type="submit" className="w-full">
          Reset password
        </Button>
      </form>
    </AuthLayout>
  );
}
