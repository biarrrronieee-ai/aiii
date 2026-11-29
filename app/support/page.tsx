import Link from "next/link";
import { redirect } from "next/navigation";
import { LifeBuoy } from "lucide-react";
import { createSupportRequest } from "@/app/actions";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { Notice } from "@/components/notice";
import { SiteHeader } from "@/components/site-header";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";

export const dynamic = "force-dynamic";

const categories = ["Account access", "Creator tools", "Publishing", "Reader experience", "Safety or reporting", "Other"];

function SupportContactCard({ canSignIn }: { canSignIn: boolean }) {
  return (
    <section className="support-card">
      <LifeBuoy size={25} aria-hidden="true" />
      <span className="eyebrow">Customer care</span>
      <h1>How can we help?</h1>
      <p>{canSignIn ? "Sign in to send a private support request and follow replies here. You can also email us directly." : "In-app support is temporarily unavailable. Please email our customer service team."}</p>
      <div className="support-actions">
        {canSignIn && <Link className="button button-dark" href="/login?message=Sign%20in%20to%20send%20a%20support%20request">Sign in to contact us</Link>}
        <a className="button button-quiet" href="mailto:biarrrronieee@gmail.com">Email customer service</a>
      </div>
    </section>
  );
}

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  const { error, sent } = await searchParams;
  if (!isSupabaseConfigured()) {
    return (
      <>
        <SiteHeader />
        <main className="support-page"><SupportContactCard canSignIn={false} /></main>
      </>
    );
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && !error) {
    return (
      <>
        <SiteHeader />
        <main className="support-page">
          <SupportContactCard canSignIn />
        </main>
      </>
    );
  }
  if (!user) redirect("/login?message=Sign%20in%20to%20send%20a%20support%20request");

  const { data: requests, error: requestsError } = await supabase.from("support_requests")
    .select("id,category,subject,message,reply,status,created_at,answered_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (requestsError) throw new Error("Unable to load your support requests.");

  return (
    <>
      <SiteHeader />
      <main className="support-page">
        <header className="support-heading">
          <span className="eyebrow">Customer care</span>
          <h1>How can we help?</h1>
          <p>Send a private request to the support team. Replies will appear here.</p>
          <a className="support-email" href="mailto:biarrrronieee@gmail.com">Prefer email? Contact biarrrronieee@gmail.com</a>
        </header>
        <Notice error={error} message={sent ? "Your request was sent. We’ll reply here as soon as we can." : undefined} />
        <section className="support-card">
          <h2>Send a support request</h2>
          <form action={createSupportRequest} className="form-stack">
            <label className="field"><span>What do you need help with?</span>
              <select name="category" defaultValue="Other">{categories.map((category) => <option key={category}>{category}</option>)}</select>
            </label>
            <label className="field"><span>Subject</span><input name="subject" required minLength={3} maxLength={120} placeholder="A short summary" /></label>
            <label className="field"><span>Tell us more</span><textarea name="message" rows={6} required minLength={10} maxLength={5000} placeholder="Describe what happened and what you need help with." /></label>
            <PendingSubmitButton className="button button-dark" pendingLabel="Sending request…">Send request</PendingSubmitButton>
          </form>
        </section>
        <section className="support-history">
          <div className="support-section-heading"><div><span className="eyebrow">Your requests</span><h2>Support history</h2></div><span>{requests.length} shown</span></div>
          {requests.length ? requests.map((request) => (
            <article className="support-request" key={request.id}>
              <div className="support-request-heading">
                <div><span className="eyebrow">{request.category}</span><h3>{request.subject}</h3></div>
                <span className={`support-status ${request.status}`}>{request.status === "answered" ? "Answered" : "Open"}</span>
              </div>
              <p className="support-message">{request.message}</p>
              <small>Submitted {new Date(request.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</small>
              {request.reply && <div className="support-reply"><strong>Support team reply</strong><p>{request.reply}</p>{request.answered_at && <small>{new Date(request.answered_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</small>}</div>}
            </article>
          )) : <p className="support-empty">You haven’t sent a support request yet.</p>}
        </section>
      </main>
    </>
  );
}
