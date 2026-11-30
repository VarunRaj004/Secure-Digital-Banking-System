import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { AuthLayout } from "../components/AuthLayout";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";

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
    <AuthLayout title="Forgot password">
      {submitted ? (
        <Alert variant="success">If that email is registered, a reset link is on its way.</Alert>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Label>
            Email
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Label>
          <Button type="submit" className="w-full">
            Send reset link
          </Button>
        </form>
      )}
      <p className="text-center text-sm text-muted-foreground">
        <Link to="/login" className="font-medium text-primary hover:underline">
          Back to log in
        </Link>
      </p>
    </AuthLayout>
  );
}
