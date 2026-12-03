import Link from "next/link";
import { LogIn, UserPlus } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { AcceptProjectInvite } from "@/components/accept-project-invite";
import { createClient } from "@/lib/supabase/server";

export default async function ProjectInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const validToken = /^[A-Za-z0-9_-]{32,128}$/.test(token);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <>
      <SiteHeader currentUser={user} />
      <main className="invite-page">
        {validToken && user ? <AcceptProjectInvite token={token} /> : (
          <div className="accept-invite-panel">
            <span className="eyebrow">PROJECT COLLABORATION</span>
            <h1>{validToken ? "Sign in to accept your invite." : "This invite link is invalid."}</h1>
            {validToken
              ? <><p>Sign in or create an account, then return to this link to join the project.</p><div className="invite-auth-actions"><Link className="button button-dark" href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}><LogIn size={15} aria-hidden="true" />Sign in</Link><Link className="button button-quiet" href={`/signup?next=${encodeURIComponent(`/invite/${token}`)}`}><UserPlus size={15} aria-hidden="true" />Create account</Link></div></>
              : <p>Ask the project owner for a new invite link.</p>}
          </div>
        )}
      </main>
    </>
  );
}
