import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, BookOpen, Layers3, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { AdminUserRow } from "@/components/admin-user-row";

export const dynamic = "force-dynamic";

const eventLabels: Record<string, string> = {
  "project.created": "created a new project",
  "chapter.published": "published a chapter",
  "chapter.unpublished": "unpublished a chapter",
  "account.suspended": "suspended an account",
  "account.reactivated": "reactivated an account",
};

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ q }, supabase] = await Promise.all([searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (user.app_metadata.role !== "admin") redirect("/dashboard");

  const query = q?.trim().slice(0, 100);
  const safeQuery = query?.replace(/[%,()_*]/g, " ").replace(/\s+/g, " ").trim();
  const [overviewResult, profilesResult, eventsResult] = await Promise.all([
    supabase.rpc("admin_overview"),
    (() => {
      let request = supabase.from("profiles").select("id,email,display_name,is_suspended,created_at").order("created_at", { ascending: false }).limit(50);
      if (safeQuery) request = request.or(`email.ilike.%${safeQuery}%,display_name.ilike.%${safeQuery}%`);
      return request;
    })(),
    supabase.from("audit_events").select("id,actor_id,event_type,target_type,target_id,created_at").order("created_at", { ascending: false }).limit(12),
  ]);
  if (overviewResult.error || profilesResult.error || eventsResult.error) throw new Error("Unable to load the admin dashboard.");
  const actorIds = [...new Set((eventsResult.data ?? []).map((event) => event.actor_id).filter((id): id is string => Boolean(id)))];
  const { data: actors, error: actorsError } = actorIds.length
    ? await supabase.from("profiles").select("id,display_name").in("id", actorIds)
    : { data: [], error: null };
  if (actorsError) throw new Error("Unable to load activity account details.");
  const actorNames = new Map((actors ?? []).map((actor) => [actor.id, actor.display_name]));
  const stats = overviewResult.data as { users: number; projects: number; chapters: number; published: number };

  return (
    <>
      <SiteHeader />
      <main className="admin-page">
        <div className="admin-heading"><div><span className="eyebrow">Studio operations</span><h1>Admin dashboard<span className="greeting-dot">.</span></h1><p>Manage accounts and review high-level studio activity.</p></div><span className="admin-badge">ADMIN ACCESS</span></div>
        <div className="admin-disclosure"><span>ⓘ</span><p>Privacy by design: this dashboard shows account details and publishing events only. Members’ private drafts and artwork are not exposed here.</p></div>
        <div className="admin-stats">
          <article><span className="stat-icon coral"><Users size={18} /></span><div><small>Registered users</small><strong>{stats.users}</strong></div></article>
          <article><span className="stat-icon peach"><Layers3 size={18} /></span><div><small>Total projects</small><strong>{stats.projects}</strong></div></article>
          <article><span className="stat-icon sage"><BookOpen size={18} /></span><div><small>Total chapters</small><strong>{stats.chapters}</strong></div></article>
          <article><span className="stat-icon lavender"><Activity size={18} /></span><div><small>Published chapters</small><strong>{stats.published}</strong></div></article>
        </div>
        <div className="admin-content-grid">
          <section className="admin-panel">
            <div className="admin-panel-heading"><div><span className="eyebrow">Community</span><h2>Accounts</h2></div><span className="project-count">LATEST 50</span></div>
            <form className="search-form" action="/admin"><input name="q" defaultValue={query} placeholder="Search name or email" aria-label="Search users" /><button className="button button-dark button-small" type="submit">Search</button>{query && <Link href="/admin" className="clear-search">Clear</Link>}</form>
            <div className="table-scroll"><table className="admin-table"><thead><tr><th>MEMBER</th><th>JOINED</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>
              {profilesResult.data?.map((profile) => <AdminUserRow key={profile.id} userId={profile.id} name={profile.display_name} email={profile.email} createdAt={profile.created_at} suspended={profile.is_suspended} />)}
              {!profilesResult.data?.length && <tr><td colSpan={4} className="table-empty">No members match that search.</td></tr>}
            </tbody></table></div>
          </section>
          <aside className="admin-panel activity-panel">
            <div className="admin-panel-heading"><div><span className="eyebrow">Keeping things moving</span><h2>Recent activity</h2></div><Activity size={17} /></div>
            <div className="activity-list">
              {eventsResult.data?.length ? eventsResult.data.map((event) => (
                <article className="activity-item" key={event.id}><span className="activity-marker" /><div><p><strong>{(event.actor_id && actorNames.get(event.actor_id)) || "A member"}</strong> {eventLabels[event.event_type] || "updated their account"}</p><small>{new Date(event.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small></div></article>
              )) : <p className="activity-empty">Activity will appear here as your community grows.</p>}
            </div>
            <p className="activity-privacy">Only necessary account and publishing events are retained.</p>
          </aside>
        </div>
        <div className="admin-back"><Link href="/dashboard">← Return to your creator dashboard</Link></div>
      </main>
    </>
  );
}
