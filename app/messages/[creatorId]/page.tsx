import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Send } from "lucide-react";
import { sendDirectMessage } from "@/app/actions";
import { Notice } from "@/components/notice";
import { SiteHeader } from "@/components/site-header";
import { createClient } from "@/lib/supabase/server";
import { PendingSubmitButton } from "@/components/pending-submit-button";

export const dynamic = "force-dynamic";

export default async function ConversationPage({
  params,
  searchParams,
}: {
  params: Promise<{ creatorId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ creatorId }, { error }, supabase] = await Promise.all([params, searchParams, createClient()]);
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

  const [{ data: sent, error: sentError }, { data: received, error: receivedError }] = await Promise.all([
    supabase.from("direct_messages").select("id,sender_id,recipient_id,body,created_at,read_at")
      .eq("sender_id", user.id).eq("recipient_id", creatorId).order("created_at"),
    supabase.from("direct_messages").select("id,sender_id,recipient_id,body,created_at,read_at")
      .eq("sender_id", creatorId).eq("recipient_id", user.id).order("created_at"),
  ]);
  if (sentError || receivedError) throw new Error("Unable to load this conversation.");
  const messages = [...(sent ?? []), ...(received ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const unreadIds = (received ?? []).filter((message) => !message.read_at).map((message) => message.id);
  if (unreadIds.length) {
    const { error: readError } = await supabase.from("direct_messages")
      .update({ read_at: new Date().toISOString() })
      .in("id", unreadIds)
      .eq("recipient_id", user.id);
    if (readError) throw new Error("Unable to mark messages as read.");
  }
  const { error: notificationReadError } = await supabase.from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", user.id)
    .eq("actor_id", creatorId)
    .eq("event_type", "direct_message")
    .is("read_at", null);
  if (notificationReadError) throw new Error("Unable to mark message notifications as read.");

  return (
    <>
      <SiteHeader />
      <main className="social-page conversation-page">
        <Link className="conversation-back" href="/messages"><ArrowLeft size={16} /> All messages</Link>
        <header className="conversation-heading">
          <span className="conversation-avatar">{creator.display_name.slice(0, 1).toUpperCase()}</span>
          <div><span className="eyebrow">Connected creator</span><h1>{creator.display_name}</h1></div>
        </header>
        {error && <Notice error={error} />}
        <section className="message-thread" aria-label={`Conversation with ${creator.display_name}`}>
          {messages.length ? messages.map((message) => (
            <article className={`message-bubble ${message.sender_id === user.id ? "message-outgoing" : "message-incoming"}`} key={message.id}>
              <p>{message.body}</p>
              <time dateTime={message.created_at}>{new Date(message.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
            </article>
          )) : <p className="thread-empty">Your messages to {creator.display_name} are private. Start the conversation below.</p>}
        </section>
        <form action={sendDirectMessage} className="message-compose">
          <input type="hidden" name="recipient_id" value={creatorId} />
          <textarea name="body" maxLength={3000} placeholder={`Message ${creator.display_name}`} aria-label="Message" required />
          <PendingSubmitButton className="button button-dark" aria-label="Send message" pendingLabel="Sending…"><Send size={16} /> Send</PendingSubmitButton>
        </form>
      </main>
    </>
  );
}
