import Link from "next/link";
import { resetPassword } from "@/app/actions";
import { SiteHeader } from "@/components/site-header";
import { Notice } from "@/components/notice";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const { error, message } = await searchParams;
  return (
    <>
      <SiteHeader />
      <main className="forgot-page">
        <div className="auth-card">
          <Link href="/login" className="back-link">← Back to log in</Link>
          <span className="eyebrow">Account recovery</span>
          <h1>Find your way back.</h1>
          <p className="muted-copy">Enter your account email and we’ll send you a secure password reset link.</p>
          <form action={resetPassword} className="form-stack">
            <Notice error={error} message={message} />
            <label className="field"><span>Email address</span><input type="email" name="email" autoComplete="email" placeholder="you@example.com" required /></label>
            <button type="submit" className="button button-dark button-wide">Send reset link <span aria-hidden>→</span></button>
          </form>
        </div>
      </main>
    </>
  );
}
