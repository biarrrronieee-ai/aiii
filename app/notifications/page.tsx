import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, Bell, Check, Heart, MessageCircle, UserRoundPlus, X } from "lucide-react";
import { markNotificationsRead, respondToCreatorConnection } from "@/app/actions";
import { Notice } from "@/components/notice";
import { SiteHeader } from "@/components/site-header";
import { createClient } from "@/lib/supabase/server";
import { PendingSubmitButton } from "@/components/pending-submit-button";

export const dynamic = "force-dynamic";

const eventDetails = {
  project_like: { label: "liked your published project", icon: Heart },
  project_comment: { label: "commented on your published project", icon: MessageCircle },
  connection_request: { label: "sent you a creator connection request", icon: UserRoundPlus },
  connection_accepted: { label: "accepted your creator connection request", icon: UserRoundPlus },
  direct_message: { label: "sent you a message", icon: MessageCircle },
} as const;

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, supabase] = await Promise.all([searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: notifications, error: notificationError }, { data: requests, error: requestError }] = await Promise.all([
    supabase.from("notifications").select("id,actor_id,event_type,project_id,connection_low,connection_high,message_id,created_at,read_at")
      .eq("recipient_id", user.id).order("created_at", { ascending: false }).limit(50),
    supabase.from("creator_connections").select("user_low,user_high,requested_by,status,updated_at")
      .or(`user_low.eq.${user.id},user_high.eq.${user.id}`),
  ]);
  if (notificationError || requestError) throw new Error("Unable to load notifications.");

  const actorIds = [...new Set((notifications ?? []).flatMap((item) => item.actor_id ? [item.actor_id] : []))];
  const projectIds = [...new Set((notifications ?? []).flatMap((item) => item.project_id ? [item.project_id] : []))];
  const [{ data: creators, error: creatorsError }, { data: projects, error: projectsError }] = await Promise.all([
    actorIds.length ? supabase.from("creator_profiles").select("id,display_name").in("id", actorIds) : Promise.resolve({ data: [], error: null }),
    projectIds.length
      ? supabase.from("projects").select("id,title,slug,chapters(chapter_number,status,published_at)").in("id", projectIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (creatorsError || projectsError) throw new Error("Unable to load notification details.");
  const names = new Map((creators ?? []).map((creator) => [creator.id, creator.display_name]));
  const projectsById = new Map((projects ?? []).map((project) => {
    const latestChapter = (project.chapters ?? [])
      .filter((chapter: { status: string }) => chapter.status === "published")
      .sort((a: { published_at: string | null }, b: { published_at: string | null }) =>
        (b.published_at ?? "").localeCompare(a.published_at ?? "")
      )[0];
    return [project.id, { ...project, latestChapter }] as const;
  }));
  const pendingRequests = new Map((requests ?? []).map((request) => [`${request.user_low}:${request.user_high}`, request]));
  const unreadCount = (notifications ?? []).filter((item) => !item.read_at).length;

  return (
    <>
      <SiteHeader currentUser={user} showUnreadCounts={false} />
      <main className="social-page">
        <header className="social-page-heading">
          <div><span className="eyebrow">Updates</span><h1>Notifications</h1><p>Likes, comments, creator connections, and messages.</p></div>
          {unreadCount > 0 && <form action={markNotificationsRead}><PendingSubmitButton className="button button-quiet" pendingLabel="Marking read…"><Check size={15} aria-hidden="true" />Mark all as read</PendingSubmitButton></form>}
        </header>
        {error && <Notice error={error} />}
        {notifications?.length ? (
          <section className="notification-list" aria-label="Recent notifications">
            {notifications.map((item) => {
              const details = eventDetails[item.event_type as keyof typeof eventDetails];
              const Icon = details.icon;
              const actorName = item.actor_id ? names.get(item.actor_id) || "A creator" : "A creator";
              const project = item.project_id ? projectsById.get(item.project_id) : null;
              const requestKey = item.connection_low && item.connection_high ? `${item.connection_low}:${item.connection_high}` : "";
              const request = pendingRequests.get(requestKey);
              let href = "/feed";
              if (item.event_type === "direct_message" && item.actor_id) href = `/messages/${item.actor_id}`;
              else if (item.event_type === "connection_accepted" && item.actor_id) href = `/messages/${item.actor_id}`;
              else if (project?.slug && project.latestChapter) href = `/read/${project.slug}/${project.latestChapter.chapter_number}`;
              const pendingForMe = item.event_type === "connection_request"
                && request?.status === "pending"
                && request.requested_by !== user.id
                && item.created_at >= request.updated_at;
              return (
                <article className={`notification-card ${item.read_at ? "" : "unread"}`} key={item.id}>
                  <span className={`notification-icon notification-${item.event_type}`}><Icon size={17} /></span>
                  <div className="notification-content">
                    <div className="notification-message-row">
                      <p><strong>{actorName}</strong> {details.label}{project ? <>: <b>{project.title}</b></> : null}</p>
                      {!item.read_at && <span className="notification-new">NEW</span>}
                    </div>
                    <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
                    {pendingForMe && request && (
                      <div className="connection-response">
                        <form action={respondToCreatorConnection}>
                          <input type="hidden" name="connection_low" value={request.user_low} />
                          <input type="hidden" name="connection_high" value={request.user_high} />
                          <input type="hidden" name="response" value="accepted" />
                          <PendingSubmitButton className="button button-dark button-small" pendingLabel="Accepting…"><Check size={14} aria-hidden="true" />Accept</PendingSubmitButton>
                        </form>
                        <form action={respondToCreatorConnection}>
                          <input type="hidden" name="connection_low" value={request.user_low} />
                          <input type="hidden" name="connection_high" value={request.user_high} />
                          <input type="hidden" name="response" value="declined" />
                          <PendingSubmitButton className="button button-quiet button-small" pendingLabel="Declining…"><X size={14} aria-hidden="true" />Decline</PendingSubmitButton>
                        </form>
                      </div>
                    )}
                    {item.event_type !== "connection_request" && <Link className="notification-link" href={href}>
                      {item.event_type === "direct_message" ? "Reply to message" : item.event_type === "connection_accepted" ? "Open conversation" : "View story"}
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </Link>}
                    {item.event_type === "connection_request" && !pendingForMe && <span className="notification-status">
                      {request?.status === "accepted" ? "Connected" : request?.status === "declined" ? "Declined" : request?.requested_by === user.id ? "Request sent" : "Pending"}
                    </span>}
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <div className="social-empty"><Bell size={22} /><h2>No notifications</h2><p>Likes, comments, and creator requests will appear here.</p></div>
        )}
      </main>
    </>
  );
}
