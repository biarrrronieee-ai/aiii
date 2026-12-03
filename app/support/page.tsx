import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BookOpen, LifeBuoy, Mail, ShieldCheck } from "lucide-react";
import { createSupportRequest } from "@/app/actions";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { Notice } from "@/components/notice";
import { SupportAssistant } from "@/components/support-assistant";
import { SupportCenterTabs } from "@/components/support-center-tabs";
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
        <SiteHeader showSupportLink={false} />
        <main className="support-page"><SupportContactCard canSignIn={false} /></main>
      </>
    );
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && !error) {
    return (
      <>
        <SiteHeader showSupportLink={false} />
        <main className="support-page">
          <div className="support-hero">
            <span className="support-hero-icon"><LifeBuoy size={19} aria-hidden="true" /></span>
            <span className="eyebrow">CUSTOMER CARE</span>
            <h1>Here to help you <span>create.</span></h1>
            <p>Get quick answers from our AI assistant, or reach out to our team for personal support.</p>
          </div>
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
      <SiteHeader showSupportLink={false} />
      <main className="support-page">
        <header className="support-heading">
          <span className="support-hero-icon"><LifeBuoy size={19} aria-hidden="true" /></span>
          <span className="eyebrow">CUSTOMER CARE</span>
          <h1>Here to help you <span>create.</span></h1>
          <p>Get a quick answer or talk to a real person. We’re here to help you make the most of Studio.</p>
        </header>
        <Notice error={error} message={sent ? "Your request was sent. We’ll reply here as soon as we can." : undefined} />
        <SupportCenterTabs
          chat={<SupportAssistant enabled={Boolean(process.env.OPENAI_API_KEY)} />}
          contact={(
            <div className="support-workspace">
              <div className="support-primary">
                <section className="support-card support-request-card" id="support-request">
                  <div className="support-card-heading">
                    <span className="support-secondary-icon"><Mail size={17} aria-hidden="true" /></span>
                    <div><span className="eyebrow">HUMAN SUPPORT</span><h2>Send us a message</h2></div>
                  </div>
                  <p>Our team will follow up here. For immediate account access, you can also <a href="mailto:biarrrronieee@gmail.com">email customer service</a>.</p>
                  <form action={createSupportRequest} className="form-stack">
                    <label className="field"><span>What do you need help with?</span>
                      <select name="category" defaultValue="Other">{categories.map((category) => <option key={category}>{category}</option>)}</select>
                    </label>
                    <label className="field"><span>Subject</span><input name="subject" required minLength={3} maxLength={120} placeholder="A short summary" /></label>
                    <label className="field"><span>Tell us more</span><textarea name="message" rows={5} required minLength={10} maxLength={5000} placeholder="Describe what happened and what you need help with." /></label>
                    <PendingSubmitButton className="button button-dark" pendingLabel="Sending request…">Send private request <ArrowRight size={15} /></PendingSubmitButton>
                  </form>
                  <div className="support-privacy-note"><ShieldCheck size={15} aria-hidden="true" /><span>Your request is private and visible only to you and our support team.</span></div>
                </section>
              </div>
              <aside className="support-sidebar">
                <section className="support-info-card">
                  <span className="support-secondary-icon"><BookOpen size={17} aria-hidden="true" /></span>
                  <span className="eyebrow">QUICK HELP</span>
                  <h2>Good to know</h2>
                  <ul>
                    <li><span>01</span><p>AI chat is great for general how-to questions.</p></li>
                    <li><span>02</span><p>Account-specific issues are best handled by our team.</p></li>
                    <li><span>03</span><p>Track every request and reply in your support history.</p></li>
                  </ul>
                </section>
                <a className="support-email-card" href="mailto:biarrrronieee@gmail.com"><span><Mail size={16} aria-hidden="true" /></span><span><strong>Prefer email?</strong><small>biarrrronieee@gmail.com</small></span><ArrowRight size={15} aria-hidden="true" /></a>
              </aside>
            </div>
          )}
          history={(
            <section className="support-history">
              <div className="support-section-heading"><div><span className="eyebrow">YOUR REQUESTS</span><h2>Support history</h2></div><span>{requests.length} shown</span></div>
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
          )}
        />
      </main>
    </>
  );
}
