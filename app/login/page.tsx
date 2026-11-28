import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { SiteHeader } from "@/components/site-header";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const { error, message } = await searchParams;
  return (
    <>
      <SiteHeader />
      <main className="auth-page">
        <div className="auth-art"><span className="eyebrow">Manga and manhwa workspace</span><h1>Write, draw,<br />and publish<br /><em>your stories.</em></h1><p>Continue from your saved projects and chapters.</p></div>
        <div className="auth-card">
          <Link href="/" className="back-link">← Back to home</Link>
          <span className="eyebrow">Welcome back</span>
          <h2>Sign in</h2>
          <p className="muted-copy">Enter your account details to open your workspace.</p>
          <AuthForm mode="login" error={error} message={message} />
        </div>
      </main>
    </>
  );
}
