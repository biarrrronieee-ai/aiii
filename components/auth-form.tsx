import Link from "next/link";
import { signIn, signUp } from "@/app/actions";
import { Notice } from "@/components/notice";
import { PendingSubmitButton } from "@/components/pending-submit-button";

export function AuthForm({ mode, error, message, next }: { mode: "login" | "signup"; error?: string; message?: string; next?: string }) {
  const isSignup = mode === "signup";
  return (
    <form action={isSignup ? signUp : signIn} className="form-stack">
      {next && <input type="hidden" name="next" value={next} />}
      <Notice error={error} message={message} />
      {isSignup && (
        <label className="field">
          <span>Your name</span>
          <input name="name" autoComplete="name" placeholder="How should we call you?" required minLength={2} maxLength={60} />
        </label>
      )}
      <label className="field">
        <span>Email address</span>
        <input type="email" name="email" autoComplete="email" placeholder="you@example.com" required />
      </label>
      <label className="field">
        <span>Password</span>
        <input type="password" name="password" autoComplete={isSignup ? "new-password" : "current-password"} placeholder={isSignup ? "At least 8 characters" : "Your password"} minLength={isSignup ? 8 : undefined} required />
      </label>
      {!isSignup && <Link href="/forgot-password" className="forgot-link">Forgot your password?</Link>}
      <PendingSubmitButton className="button button-dark button-wide" pendingLabel={isSignup ? "Creating account…" : "Signing in…"}>{isSignup ? "Create account" : "Sign in"} <span aria-hidden>→</span></PendingSubmitButton>
      {isSignup ? (
        <p className="form-footnote">By joining, you agree to create and share only content you have the rights to publish.</p>
      ) : (
        <p className="form-switch">New to the studio? <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}>Create an account</Link></p>
      )}
    </form>
  );
}
