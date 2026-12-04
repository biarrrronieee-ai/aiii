import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, Compass, MessageCircle } from "lucide-react";
import { Notice } from "@/components/notice";
import { SiteHeader } from "@/components/site-header";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, supabase] = await Promise.all([searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: connections, error: connectionsError }, { data: messages, error: messagesError }, { data: blocks, error: blocksError }] = await Promise.all([
    supabase.from("creator_connections").select("user_low,user_high")
      .or(`user_low.eq.${user.id},user_high.eq.${user.id}`).eq("status", "accepted"),
    supabase.from("direct_messages").select("id,sender_id,recipient_id,body,created_at,read_at")
      .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`).order("created_at", { ascending: false }).limit(200),
    supabase.from("user_blocks").select("blocked_id").eq("blocker_id", user.id),
  ]);
  if (connectionsError || messagesError || blocksError) throw new Error("Unable to load messages.");
  const blockedIds = new Set((blocks ?? []).map((block) => block.blocked_id));
  const connectionIds = (connections ?? []).map((connection) =>
    connection.user_low === user.id ? connection.user_high : connection.user_low
  ).filter((creatorId) => !blockedIds.has(creatorId));
  const { data: creators, error: creatorsError } = connectionIds.length
    ? await supabase.from("creator_profiles").select("id,display_name").in("id", connectionIds)
    : { data: [], error: null };
  if (creatorsError) throw new Error("Unable to load creator details.");
  const creatorNames = new Map((creators ?? []).map((creator) => [creator.id, creator.display_name]));
  const latestMessages = new Map<string, NonNullable<typeof messages>[number]>();
  for (const message of messages ?? []) {
    const otherId = message.sender_id === user.id ? message.recipient_id : message.sender_id;
    if (!latestMessages.has(otherId)) latestMessages.set(otherId, message);
  }
  const conversations = connectionIds.map((creatorId) => ({
    creatorId,
    name: creatorNames.get(creatorId) || "Creator",
    latest: latestMessages.get(creatorId),
    unread: (messages ?? []).filter((message) => message.sender_id === creatorId && message.recipient_id === user.id && !message.read_at).length,
  })).sort((a, b) => (b.latest?.created_at ?? "").localeCompare(a.latest?.created_at ?? ""));

  return (
    <>
      <SiteHeader currentUser={user} showUnreadCounts={false} />
      <main className="social-page">
        <header className="social-page-heading"><div><span className="eyebrow">Private conversations</span><h1>Messages</h1><p>Message creators after they accept your connection request.</p></div></header>
        {error && <Notice error={error} />}
        {conversations.length ? (
          <>
            <section className="active-creators" aria-label="Connected creators">
              <h2>Creators</h2>
              <div>{conversations.slice(0, 10).map((conversation) => (
                <Link href={`/messages/${conversation.creatorId}`} key={conversation.creatorId} className="active-creator">
                  <span className="conversation-avatar">{conversation.name.slice(0, 1).toUpperCase()}<i /></span>
                  <span>{conversation.name}</span>
                </Link>
              ))}</div>
            </section>
            <section className="conversation-list" aria-label="Conversations">
              {conversations.map((conversation) => (
                <Link className={`conversation-row ${conversation.unread ? "conversation-unread" : ""}`} href={`/messages/${conversation.creatorId}`} key={conversation.creatorId}>
                  <span className="conversation-avatar">{conversation.name.slice(0, 1).toUpperCase()}</span>
                  <span className="conversation-copy">
                    <span className="conversation-name-row">
                      <strong>{conversation.name}</strong>
                      {conversation.unread > 0 && <span className="conversation-unread-count" role="status">{conversation.unread > 99 ? "99+" : conversation.unread} unread</span>}
                    </span>
                    <small>{conversation.latest?.body ?? "You are connected. Start a conversation."}</small>
                  </span>
                  <span className="conversation-meta">
                    {conversation.latest && <time dateTime={conversation.latest.created_at}>{new Date(conversation.latest.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>}
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </section>
          </>
        ) : (
          <div className="social-empty"><MessageCircle size={22} /><h2>No conversations yet</h2><p>Send a connection request from a creator’s project in the feed. You can message once it is accepted.</p><Link className="button button-dark" href="/feed"><Compass size={15} aria-hidden="true" />Browse the feed</Link></div>
        )}
      </main>
    </>
  );
}
