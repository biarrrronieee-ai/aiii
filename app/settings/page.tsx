import Link from "next/link";
import { redirect } from "next/navigation";
import { KeyRound, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { updateCreatorProfile, updatePassword } from "@/app/actions";
import { Notice } from "@/components/notice";
import { PendingSubmitButton } from "@/components/pending-submit-button";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string; recovery?: string }> }) {
  const [{ error, message, recovery }, supabase] = await Promise.all([searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: creatorProfile }] = await Promise.all([
    supabase.from("profiles").select("display_name,email,created_at").eq("id", user.id).maybeSingle(),
    supabase.from("creator_profiles").select("bio,avatar_url").eq("id", user.id).maybeSingle(),
  ]);
  return (
    <>
      <SiteHeader />
      <main className="settings-page">
        <div className="settings-heading"><span className="eyebrow">Your account</span><h1>Settings</h1><p>Keep your account up to date and your access secure.</p></div>
        <Notice error={error} message={message} />
        <section className="settings-card"><div className="settings-card-heading"><div><h2>Public creator profile</h2><p>Help readers discover you and your stories.</p></div><span className="settings-icon">✳</span></div>
          <form action={updateCreatorProfile} className="form-stack">
            <label className="field"><span>Display name</span><input name="display_name" defaultValue={profile?.display_name || user.user_metadata.display_name || ""} required minLength={2} maxLength={60} /></label>
            <label className="field"><span>Short bio</span><textarea name="bio" defaultValue={creatorProfile?.bio ?? ""} rows={4} maxLength={500} placeholder="Tell readers what you create." /></label>
            <label className="field"><span>Avatar image URL <i>Optional, HTTPS only</i></span><input type="url" name="avatar_url" defaultValue={creatorProfile?.avatar_url ?? ""} placeholder="https://example.com/avatar.png" /></label>
            <label className="field"><span>Email address</span><input value={profile?.email || user.email || ""} readOnly disabled /><small>Your sign-in email is managed by your authentication provider.</small></label>
            <PendingSubmitButton className="button button-dark settings-submit" pendingLabel="Saving profile…"><Save size={15} aria-hidden="true" />Save profile</PendingSubmitButton>
          </form>
          <Link className="settings-profile-link" href={`/creators/${user.id}`}>View public profile</Link>
        </section>
        <section className="settings-card"><div className="settings-card-heading"><div><h2>Change password</h2><p>Choose a password with at least 8 characters.</p></div><span className="settings-icon">⌑</span></div>
          {recovery && <p className="notice notice-success">You’re signed in securely. Set a new password below to finish your reset.</p>}
          <form action={updatePassword} className="form-stack">
            <label className="field"><span>New password</span><input type="password" name="password" autoComplete="new-password" minLength={8} required placeholder="At least 8 characters" /></label>
            <PendingSubmitButton className="button button-dark settings-submit" pendingLabel="Updating password…"><KeyRound size={15} aria-hidden="true" />Update password</PendingSubmitButton>
          </form>
        </section>
        <p className="settings-meta">Member since {profile?.created_at ? new Date(profile.created_at).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "recently"}</p>
      </main>
    </>
  );
}
