import { useState } from "react";
import { ApiError, staffLogin } from "../api/complaints.js";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@shared/components/ui/index.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function StaffLoginPage({ onLoginSuccess, notice = "" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    if (loading) return;

    const trimmedEmail = email.trim().toLowerCase();
    const nextErrors = {};
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid staff email address.";
    }
    if (!password) {
      nextErrors.password = "Password is required.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setLoading(true);
    setError("");
    setFieldErrors({});

    try {
      const data = await staffLogin(trimmedEmail, password);
      setPassword("");
      onLoginSuccess(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message || "Invalid email or password.");
      } else {
        setError("We could not reach the server. Please check your connection and try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <Card>
        <CardHeader className="border-b border-[var(--border-hairline)] pb-5">
          <CardTitle>Staff &amp; Management Sign In</CardTitle>
          <CardDescription>
            Sign in with your shared department, Front Desk, or Management credentials.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-6 space-y-5">
          {notice && <Alert tone="info">{notice}</Alert>}
          {error && <Alert tone="error">{error}</Alert>}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <Input
              id="staff-email"
              name="email"
              type="email"
              label="Email Address"
              autoComplete="username"
              required
              value={email}
              disabled={loading}
              error={fieldErrors.email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                if (error) setError("");
              }}
              placeholder="department@peniel.example"
            />

            <Input
              id="staff-password"
              name="password"
              type="password"
              label="Password"
              autoComplete="current-password"
              required
              value={password}
              disabled={loading}
              error={fieldErrors.password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
                if (error) setError("");
              }}
            />

            <div className="pt-1">
              <Button
                type="submit"
                variant="amber"
                size="lg"
                loading={loading}
                className="w-full"
              >
                {loading ? "Signing in..." : "Sign In"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
