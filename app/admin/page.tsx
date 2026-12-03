import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, BookOpen, Layers3, Search, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { AdminUserRow } from "@/components/admin-user-row";
import { AdminReportRow } from "@/components/admin-report-row";
import { AdminSupportRow } from "@/components/admin-support-row";
import { Notice } from "@/components/notice";

export const dynamic = "force-dynamic";

const eventLabels: Record<string, string> = {
  "project.created": "created a new project",
  "chapter.published": "published a chapter",
  "chapter.unpublished": "unpublished a chapter",
  "account.suspended": "suspended an account",
  "account.reactivated": "reactivated an account",
};

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ q?: string; support?: string; supportError?: string }> }) {
  const [{ q, support, supportError }, supabase] = await Promise.all([searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (user.app_metadata.role !== "admin") redirect("/dashboard");

  const query = q?.trim().slice(0, 100);
  const safeQuery = query?.replace(/[%,()_*]/g, " ").replace(/\s+/g, " ").trim();
  const [overviewResult, profilesResult, eventsResult, reportsResult, supportResult] = await Promise.all([
    supabase.rpc("admin_overview"),
    (() => {
      let request = supabase.from("profiles").select("id,email,display_name,is_suspended,created_at").order("created_at", { ascending: false }).limit(50);
      if (safeQuery) request = request.or(`email.ilike.%${safeQuery}%,display_name.ilike.%${safeQuery}%`);
      return request;
    })(),
    supabase.from("audit_events").select("id,actor_id,event_type,target_type,target_id,created_at").order("created_at", { ascending: false }).limit(12),
    supabase.from("content_reports").select("id,reporter_id,reported_user_id,project_id,reason,details,status,created_at")
      .eq("status", "open").order("created_at", { ascending: false }).limit(20),
    supabase.from("support_requests").select("id,user_id,category,subject,message,created_at")
      .eq("status", "open").order("created_at", { ascending: false }).limit(50),
  ]);
  if (overviewResult.error || profilesResult.error || eventsResult.error || reportsResult.error || supportResult.error) throw new Error("Unable to load the admin dashboard.");
  const actorIds = [...new Set((eventsResult.data ?? []).map((event) => event.actor_id).filter((id): id is string => Boolean(id)))];
  const { data: actors, error: actorsError } = actorIds.length
    ? await supabase.from("profiles").select("id,display_name").in("id", actorIds)
    : { data: [], error: null };
  if (actorsError) throw new Error("Unable to load activity account details.");
  const actorNames = new Map((actors ?? []).map((actor) => [actor.id, actor.display_name]));
  const reportUserIds = [...new Set((reportsResult.data ?? []).flatMap((report) => [report.reporter_id, ...(report.reported_user_id ? [report.reported_user_id] : [])]))];
  const reportProjectIds = [...new Set((reportsResult.data ?? []).flatMap((report) => report.project_id ? [report.project_id] : []))];
  const [{ data: reportUsers, error: reportUsersError }, { data: reportProjects, error: reportProjectsError }] = await Promise.all([
    reportUserIds.length ? supabase.from("profiles").select("id,display_name").in("id", reportUserIds) : Promise.resolve({ data: [], error: null }),
    reportProjectIds.length ? supabase.from("projects").select("id,title").in("id", reportProjectIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (reportUsersError || reportProjectsError) throw new Error("Unable to load report details.");
  const reportUserNames = new Map((reportUsers ?? []).map((item) => [item.id, item.display_name]));
  const reportProjectNames = new Map((reportProjects ?? []).map((item) => [item.id, item.title]));
  const supportUserIds = [...new Set((supportResult.data ?? []).map((request) => request.user_id))];
  const { data: supportUsers, error: supportUsersError } = supportUserIds.length
    ? await supabase.from("profiles").select("id,display_name,email").in("id", supportUserIds)
    : { data: [], error: null };
  if (supportUsersError) throw new Error("Unable to load support contact details.");
  const supportUserMap = new Map((supportUsers ?? []).map((item) => [item.id, item]));
  const stats = overviewResult.data as { users: number; projects: number; chapters: number; published: number };

  return (
    <>
      <SiteHeader />
      <main className="admin-page">
        <div className="admin-heading"><div><span className="eyebrow">Studio operations</span><h1>Admin dashboard<span className="greeting-dot">.</span></h1><p>Manage accounts and review high-level studio activity.</p></div><span className="admin-badge">ADMIN ACCESS</span></div>
        <div className="admin-disclosure"><span>ⓘ</span><p>Privacy by design: admins see account details, publishing events, and support messages submitted for help. Members’ private drafts and artwork are not exposed here.</p></div>
        <div className="admin-stats">
          <article><span className="stat-icon coral"><Users size={18} /></span><div><small>Registered users</small><strong>{stats.users}</strong></div></article>
          <article><span className="stat-icon peach"><Layers3 size={18} /></span><div><small>Total projects</small><strong>{stats.projects}</strong></div></article>
          <article><span className="stat-icon sage"><BookOpen size={18} /></span><div><small>Total chapters</small><strong>{stats.chapters}</strong></div></article>
          <article><span className="stat-icon lavender"><Activity size={18} /></span><div><small>Published chapters</small><strong>{stats.published}</strong></div></article>
        </div>
        <div className="admin-content-grid">
          <section className="admin-panel">
            <div className="admin-panel-heading"><div><span className="eyebrow">Community</span><h2>Accounts</h2></div><span className="project-count">LATEST 50</span></div>
            <form className="search-form" action="/admin"><input name="q" defaultValue={query} placeholder="Search name or email" aria-label="Search users" /><button className="button button-dark button-small" type="submit"><Search size={14} aria-hidden="true" />Search</button>{query && <Link href="/admin" className="clear-search">Clear</Link>}</form>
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
        <section className="admin-panel moderation-panel">
          <div className="admin-panel-heading"><div><span className="eyebrow">Community safety</span><h2>Open reports</h2></div><span className="project-count">{reportsResult.data?.length ?? 0} OPEN</span></div>
          {reportsResult.data?.length ? reportsResult.data.map((report) => (
            <AdminReportRow key={report.id} reportId={report.id} reporter={reportUserNames.get(report.reporter_id) || "Member"}
              target={report.reported_user_id ? reportUserNames.get(report.reported_user_id) || "Creator" : reportProjectNames.get(report.project_id ?? "") || "Project"}
              reason={report.reason} details={report.details} createdAt={report.created_at} />
          )) : <p className="activity-empty">No open reports. Thanks for keeping the community thoughtful.</p>}
        </section>
        <section className="admin-panel moderation-panel">
          <div className="admin-panel-heading"><div><span className="eyebrow">Customer care</span><h2>Open support requests</h2></div><span className="project-count">{supportResult.data?.length ?? 0} OPEN</span></div>
          <Notice error={supportError} message={support ? "Reply sent. The member can see it on their Support page." : undefined} />
          {supportResult.data?.length ? supportResult.data.map((request) => {
            const member = supportUserMap.get(request.user_id);
            return <AdminSupportRow key={request.id} request={request} displayName={member?.display_name || "Member"} email={member?.email || ""} />;
          }) : <p className="activity-empty">No open support requests. New member requests will appear here.</p>}
        </section>
        <div className="admin-back"><Link href="/dashboard">← Return to your creator dashboard</Link></div>
      </main>
    </>
  );
}
