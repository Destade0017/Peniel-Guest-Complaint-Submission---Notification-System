import { useRef, useState } from "react";
import { ApiError, staffLogin } from "../api/staffAuth.js";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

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
      if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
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
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] pb-5 sm:px-7 sm:pt-7">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--brand-pine-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine)]"
            >
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                <path
                  fillRule="evenodd"
                  d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                  clipRule="evenodd"
                />
              </svg>
            </span>
            <div className="min-w-0">
              <CardTitle>Staff &amp; Management Sign In</CardTitle>
            </div>
          </div>
          <CardDescription className="mt-2.5">
            Sign in with your shared department, Front Desk, or Management credentials.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 pt-6 pb-7 sm:px-7 sm:pt-7">
          {notice && <Alert tone="info">{notice}</Alert>}
          {error && <Alert tone="error">{error}</Alert>}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <Input
              ref={emailRef}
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
              ref={passwordRef}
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

            <div className="pt-2">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={loading}
                className="w-full"
              >
                {loading ? "Signing in..." : "Sign In"}
              </Button>
            </div>
          </form>
        </CardContent>

        <CardFooter className="justify-center px-5 py-3 text-center text-xs text-[var(--text-tertiary)] sm:px-7">
          Authorised Peniel Serviced Apartments staff accounts only.
        </CardFooter>
      </Card>
    </div>
  );
}
