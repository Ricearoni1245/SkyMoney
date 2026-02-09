import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { http } from "../api/http";
import { useToast } from "../components/Toast";

function useQueryParams() {
  const location = useLocation();
  return useMemo(() => new URLSearchParams(location.search), [location.search]);
}

export default function VerifyPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const params = useQueryParams();
  const { push } = useToast();

  const [email, setEmail] = useState(params.get("email") || "");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [resendPending, setResendPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = params.get("next") || "/";

  useEffect(() => {
    const prefEmail = params.get("email");
    if (prefEmail) setEmail(prefEmail);
  }, [params]);

  const emailError = !email.trim() ? "Email is required." : "";
  const codeError = !code.trim() ? "Verification code is required." : "";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (emailError || codeError) {
      setError(emailError || codeError);
      return;
    }
    setPending(true);
    try {
      await http("/auth/verify", {
        method: "POST",
        body: { email, code },
        skipAuthRedirect: true,
      });
      await qc.invalidateQueries({ queryKey: ["auth", "session"] });
      navigate(next, { replace: true });
    } catch (err: any) {
      const message = err?.data?.message || err?.message || "Invalid code.";
      setError(message);
    } finally {
      setPending(false);
    }
  }

  async function handleResend() {
    if (!email.trim()) {
      setError("Enter your email first.");
      return;
    }
    setResendPending(true);
    try {
      await http("/auth/verify/resend", {
        method: "POST",
        body: { email },
        skipAuthRedirect: true,
      });
      push("ok", "Verification code sent.");
    } catch (err: any) {
      push("err", err?.message ?? "Unable to resend code.");
    } finally {
      setResendPending(false);
    }
  }

  return (
    <div className="flex justify-center py-16 px-4">
      <div className="card w-full max-w-md">
        <h1 className="section-title mb-2">Verify your email</h1>
        <p className="muted mb-6">
          Enter the verification code we sent to your inbox to activate your account.
        </p>
        {error && <div className="alert alert-error mb-4">{error}</div>}
        <form className="stack gap-4" onSubmit={handleSubmit}>
          <label className="stack gap-1">
            <span className="text-sm font-medium">Email</span>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </label>
          <label className="stack gap-1">
            <span className="text-sm font-medium">Verification code</span>
            <input
              className="input"
              type="text"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="6-digit code"
            />
          </label>
          <button className="btn primary" type="submit" disabled={pending}>
            {pending ? "Verifying..." : "Verify email"}
          </button>
        </form>
        <button
          className="btn btn-outline w-full mt-3"
          type="button"
          onClick={handleResend}
          disabled={resendPending}
        >
          {resendPending ? "Sending..." : "Resend code"}
        </button>
        <p className="muted text-sm mt-6 text-center">
          Need to log in? <Link className="link" to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
