import { useRef, useState } from "react";
import { ApiError, staffLogin } from "../api/staffAuth.js";
import { StaffBrandMark } from "../components/StaffBrandMark.jsx";
import { Alert, Button, Input } from "@shared/components/ui/index.js";

const EMAIL_REGEX = /^[^\s@]+\@[^\s@]+\.[^\s@]+$/;

export function StaffLoginPage({ onLoginSuccess, notice = "" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
      setShowPassword(false);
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
    <div className="mx-auto w-full max-w-[440px]">
      <div className="staff-card-gold-top rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-5 shadow-[var(--shadow-xs)] sm:px-8 sm:py-8">
        {/* Brand Header (D1) */}
        <div className="flex items-center gap-3">
          <StaffBrandMark size="md" alt="Peniel Apartments" />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
              Peniel Apartments
            </p>
            <p className="text-[12px] text-[var(--text-tertiary)]">Staff Portal</p>
          </div>
        </div>

        {/* Left-Aligned Title & Subtitle */}
        <div className="mt-5 sm:mt-7">
          <h1 className="text-[20px] font-semibold leading-tight tracking-[-0.025em] text-[var(--text-primary)] sm:text-[24px]">
            Sign in to Staff Portal
          </h1>
          <p className="mt-1 text-[13px] leading-snug text-[var(--text-secondary)] sm:mt-1.5 sm:text-[14px]">
            Hospitality Operations &amp; Guest Recovery
          </p>
        </div>

        <div className="mt-5 space-y-4 sm:mt-6 sm:space-y-5">
          {notice && <Alert tone="info">{notice}</Alert>}
          {error && <Alert tone="error">{error}</Alert>}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <Input
              ref={emailRef}
              id="staff-email"
              name="email"
              type="email"
              label="Work Email"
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
              placeholder="Enter your work email"
            />

            <Input
              ref={passwordRef}
              id="staff-password"
              name="password"
              type={showPassword ? "text" : "password"}
              label="Password"
              autoComplete="current-password"
              required
              value={password}
              disabled={loading}
              error={fieldErrors.password}
              hint="Password managers and paste are supported."
              placeholder="Enter your password"
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
                if (error) setError("");
              }}
              endAdornment={
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  disabled={loading}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="rounded-[6px] px-2 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted-surface)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] cursor-pointer transition-colors duration-[var(--duration-fast)]"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              }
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
        </div>

        <div className="mt-5 border-t border-[var(--border-hairline)] pt-4 text-center text-[12px] leading-relaxed text-[var(--text-tertiary)] sm:mt-6 sm:pt-5">
          Authorised staff only &middot; Need account access? Contact Operations Admin.
        </div>
      </div>
    </div>
  );
}
