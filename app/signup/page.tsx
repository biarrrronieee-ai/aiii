import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { SiteHeader } from "@/components/site-header";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  return (
    <>
      <SiteHeader />
      <main className="auth-page">
        <div className="auth-art signup-art"><span className="eyebrow">Creator account</span><h1>Create projects,<br />chapters, and<br /><em>page artwork.</em></h1><p>Use one workspace for scripts, drawing, and publishing.</p></div>
        <div className="auth-card">
          <Link href="/" className="back-link">← Back to home</Link>
          <span className="eyebrow">Account setup</span>
          <h2>Create account</h2>
          <p className="muted-copy">Set up a workspace for your manga or manhwa projects.</p>
          <AuthForm mode="signup" error={error} next={next} />
        </div>
      </main>
    </>
  );
}
