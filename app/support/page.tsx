import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, LifeBuoy, LogIn, Mail, ShieldCheck } from "lucide-react";
import { createSupportRequest } from "@/app/actions";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { Notice } from "@/components/notice";
import { SupportAssistant } from "@/components/support-assistant";
import { SupportCenterTabs } from "@/components/support-center-tabs";
import { SiteHeader } from "@/components/site-header";
import { BilingualCopy } from "@/components/bilingual-copy";
import { InstallAppButton } from "@/components/install-app-button";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";

export const dynamic = "force-dynamic";

const categories = [
  { value: "Account access", filipino: "Pag-access sa account" },
  { value: "Creator tools", filipino: "Mga tool para sa creator" },
  { value: "Publishing", filipino: "Pag-publish" },
  { value: "Reader experience", filipino: "Karanasan sa pagbabasa" },
  { value: "Safety or reporting", filipino: "Kaligtasan o pag-uulat" },
  { value: "Other", filipino: "Iba pa" },
];

function SupportContactCard({ canSignIn }: { canSignIn: boolean }) {
  return (
    <section className="support-card">
      <LifeBuoy size={25} aria-hidden="true" />
      <span className="eyebrow">CUSTOMER CARE · SERBISYO SA CUSTOMER</span>
      <h1><BilingualCopy english="How can we help?" filipino="Paano kami makakatulong?" /></h1>
      <p>{canSignIn
        ? <BilingualCopy english="Sign in to contact our team." filipino="Mag-sign in para makipag-ugnayan sa aming team." />
        : <BilingualCopy english="Support is unavailable. Please email us." filipino="Hindi available ang support. I-email kami." />}</p>
      <div className="support-actions">
        {canSignIn && <Link className="button button-dark" href="/login?message=Sign%20in%20to%20send%20a%20support%20request"><LogIn size={15} aria-hidden="true" /><BilingualCopy english="Sign in to contact us" filipino="Mag-sign in para makipag-ugnayan" /></Link>}
        <a className="button button-quiet" href="mailto:biarrrronieee@gmail.com"><Mail size={15} aria-hidden="true" /><BilingualCopy english="Email customer service" filipino="I-email ang customer service" /></a>
      </div>
      <div className="support-install-prompt">
        <InstallAppButton />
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
        <main className="support-page"><div className="support-contact-fallback"><SupportContactCard canSignIn={false} /></div></main>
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
          <span className="eyebrow">CUSTOMER CARE · SERBISYO SA CUSTOMER</span>
          <h1><BilingualCopy english="Here to help you create." filipino="Nandito kami para tulungan kang lumikha." /></h1>
          <div className="support-install-prompt">
            <InstallAppButton />
          </div>
        </header>
        <Notice error={error} message={sent ? "Request sent. We’ll reply here. / Naipadala na. Dito kami sasagot." : undefined} />
        <SupportCenterTabs
          chat={<SupportAssistant enabled={Boolean(process.env.OPENAI_API_KEY)} />}
          contact={(
            <section className="support-card support-request-card" id="support-request">
              <div className="support-card-heading">
                <span className="support-secondary-icon"><Mail size={17} aria-hidden="true" /></span>
                <div><span className="eyebrow">HUMAN SUPPORT · TAONG KATULONG</span><h2><BilingualCopy english="Send us a message" filipino="Magpadala ng mensahe" /></h2></div>
              </div>
              <p><BilingualCopy english="We’ll reply to your request here." filipino="Dito kami sasagot sa request mo." /> <a href="mailto:biarrrronieee@gmail.com">biarrrronieee@gmail.com</a></p>
              <form action={createSupportRequest} className="form-stack">
                <label className="field"><span><BilingualCopy english="What do you need help with?" filipino="Ano ang maitutulong namin?" /></span>
                  <select name="category" defaultValue="Other">{categories.map((category) => <option key={category.value} value={category.value}>{category.value} · {category.filipino}</option>)}</select>
                </label>
                <label className="field"><span><BilingualCopy english="Subject" filipino="Paksa" /></span><input name="subject" required minLength={3} maxLength={120} placeholder="Summary / Buod" /></label>
                <label className="field"><span><BilingualCopy english="Message" filipino="Mensahe" /></span><textarea name="message" rows={5} required minLength={10} maxLength={5000} placeholder="Describe the issue / Ilarawan ang problema" /></label>
                <PendingSubmitButton className="button button-dark" pendingLabel="Sending… / Ipinapadala…"><BilingualCopy english="Send request" filipino="Ipadala ang request" /> <ArrowRight size={15} /></PendingSubmitButton>
              </form>
              <div className="support-privacy-note"><ShieldCheck size={15} aria-hidden="true" /><span><BilingualCopy english="Private to you and our support team." filipino="Ikaw at ang aming support team lang ang makakakita nito." /></span></div>
            </section>
          )}
          history={(
            <section className="support-history">
              <div className="support-section-heading"><h2><BilingualCopy english="Your requests" filipino="Mga request mo" /></h2><span>{requests.length}</span></div>
              {requests.length ? requests.map((request) => (
                <article className="support-request" key={request.id}>
                  <div className="support-request-heading">
                    <div><span className="eyebrow">{categories.find((category) => category.value === request.category)?.filipino ?? request.category}</span><h3>{request.subject}</h3></div>
                    <span className={`support-status ${request.status}`}>{request.status === "answered" ? "Answered · Nasagot" : "Open · Bukas"}</span>
                  </div>
                  <p className="support-message">{request.message}</p>
                  <small>Submitted · Naipadala {new Date(request.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}</small>
                  {request.reply && <div className="support-reply"><strong>Support team reply · Sagot ng support team</strong><p>{request.reply}</p>{request.answered_at && <small>{new Date(request.answered_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}</small>}</div>}
                </article>
              )) : <p className="support-empty">You haven’t sent a support request yet. / Wala ka pang naipapadalang support request.</p>}
            </section>
          )}
        />
      </main>
    </>
  );
}
