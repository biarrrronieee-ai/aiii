import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { SiteHeader } from "@/components/site-header";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const { error, message } = await searchParams;
  return (
    <>
      <SiteHeader />
      <main className="auth-page">
        <div className="auth-art"><span className="eyebrow">A place for your imagination</span><h1>Your next<br />chapter starts<br /><em>right here.</em></h1><p>Pick up where inspiration left you.</p><div className="auth-quote"><span>✳</span> “Every page is a chance to begin again.”</div></div>
        <div className="auth-card">
          <Link href="/" className="back-link">← Back to home</Link>
          <span className="eyebrow">Welcome back</span>
          <h2>Step into your studio.</h2>
          <p className="muted-copy">Your stories are right where you left them.</p>
          <AuthForm mode="login" error={error} message={message} />
        </div>
      </main>
    </>
  );
}
