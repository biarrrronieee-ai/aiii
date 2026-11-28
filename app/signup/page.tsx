import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { SiteHeader } from "@/components/site-header";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <SiteHeader />
      <main className="auth-page">
        <div className="auth-art signup-art"><span className="eyebrow">For the worlds in your head</span><h1>Imagine it.<br /><em>Then make it</em><br />real.</h1><p>Your characters are waiting to meet the page.</p><div className="auth-quote"><span>✳</span> Writing desk, sketchbook, publishing home — all yours.</div></div>
        <div className="auth-card">
          <Link href="/" className="back-link">← Back to home</Link>
          <span className="eyebrow">Your story begins</span>
          <h2>Make room for ideas.</h2>
          <p className="muted-copy">Create your account and start building your world.</p>
          <AuthForm mode="signup" error={error} />
        </div>
      </main>
    </>
  );
}
