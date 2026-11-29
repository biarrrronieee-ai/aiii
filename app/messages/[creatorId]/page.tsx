import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { ConversationThread } from "@/components/conversation-thread";
import { SiteHeader } from "@/components/site-header";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ creatorId: string }>;
}) {
  const [{ creatorId }, supabase] = await Promise.all([params, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(creatorId) || creatorId === user.id) {
    redirect("/messages");
  }
  const [userLow, userHigh] = [user.id, creatorId].sort();
  const [{ data: connection, error: connectionError }, { data: creator, error: creatorError }, { data: blocked, error: blockError }] = await Promise.all([
    supabase.from("creator_connections").select("status").eq("user_low", userLow).eq("user_high", userHigh).maybeSingle(),
    supabase.from("creator_profiles").select("display_name").eq("id", creatorId).maybeSingle(),
    supabase.from("user_blocks").select("blocked_id").eq("blocker_id", user.id).eq("blocked_id", creatorId).maybeSingle(),
  ]);
  if (connectionError || creatorError || blockError) throw new Error("Unable to load this creator conversation.");
  if (connection?.status !== "accepted" || !creator || blocked) redirect("/messages");

  const { data: messages, error: messagesError } = await supabase.from("direct_messages")
    .select("id,sender_id,recipient_id,body,created_at,read_at")
    .or(`and(sender_id.eq.${user.id},recipient_id.eq.${creatorId}),and(sender_id.eq.${creatorId},recipient_id.eq.${user.id})`)
    .order("created_at");
  if (messagesError) throw new Error("Unable to load this conversation.");
  const unreadIds = (messages ?? []).filter((message) => message.recipient_id === user.id && !message.read_at).map((message) => message.id);
  const [messageReadResult, notificationReadResult] = await Promise.all([
    unreadIds.length
      ? supabase.from("direct_messages").update({ read_at: new Date().toISOString() }).in("id", unreadIds).eq("recipient_id", user.id)
      : Promise.resolve({ error: null }),
    supabase.from("notifications").update({ read_at: new Date().toISOString() })
      .eq("recipient_id", user.id).eq("actor_id", creatorId).eq("event_type", "direct_message").is("read_at", null),
  ]);
  if (messageReadResult.error) throw new Error("Unable to mark messages as read.");
  if (notificationReadResult.error) throw new Error("Unable to mark message notifications as read.");

  return (
    <>
      <SiteHeader currentUser={user} showUnreadCounts={false} showSupportLink={false} />
      <main className="social-page conversation-page">
        <Link className="conversation-back" href="/messages"><ArrowLeft size={16} /> All messages</Link>
        <header className="conversation-heading">
          <span className="conversation-avatar">{creator.display_name.slice(0, 1).toUpperCase()}</span>
          <div><span className="eyebrow">Connected creator</span><h1>{creator.display_name}</h1><p className="conversation-privacy"><LockKeyhole size={13} /> Private conversation</p></div>
        </header>
        <ConversationThread
          key={creatorId}
          initialMessages={messages ?? []}
          userId={user.id}
          recipientId={creatorId}
          creatorName={creator.display_name}
        />
      </main>
    </>
  );
}
