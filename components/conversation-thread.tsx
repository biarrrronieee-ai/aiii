"use client";

import { memo, useEffect, useRef, useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { sendDirectMessage } from "@/app/actions";

type Message = {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
  pending?: boolean;
};

const MessageBubble = memo(function MessageBubble({ message, userId }: { message: Message; userId: string }) {
  return (
    <article className={`message-bubble ${message.sender_id === userId ? "message-outgoing" : "message-incoming"}`}>
      <p>{message.body}</p>
      {message.pending
        ? <span className="message-pending" role="status">Sending…</span>
        : <time dateTime={message.created_at}>{new Date(message.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>}
    </article>
  );
});

export function ConversationThread({
  initialMessages,
  userId,
  recipientId,
  creatorName,
}: {
  initialMessages: Message[];
  userId: string;
  recipientId: string;
  creatorName: string;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef("");
  const mounted = useRef(false);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: mounted.current ? "smooth" : "auto", block: "end" });
    mounted.current = true;
  }, [messages.length]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const messageBody = body.trim();
    if (!messageBody) return;

    const optimisticId = crypto.randomUUID();
    const optimisticMessage: Message = {
      id: optimisticId,
      sender_id: userId,
      recipient_id: recipientId,
      body: messageBody,
      created_at: new Date().toISOString(),
      read_at: null,
      pending: true,
    };
    setMessages((current) => [...current, optimisticMessage]);
    setBody("");
    bodyRef.current = "";
    setError("");

    try {
      const result = await sendDirectMessage(recipientId, messageBody);
      if (result.error || !result.message) {
        setMessages((current) => current.filter((message) => message.id !== optimisticId));
        if (!bodyRef.current) {
          setBody(messageBody);
          bodyRef.current = messageBody;
        }
        setError(result.error || "Message could not be saved. Please try again.");
        return;
      }
      setMessages((current) => current.map((message) =>
        message.id === optimisticId ? result.message : message
      ));
      textareaRef.current?.focus();
    } catch {
      setMessages((current) => current.filter((message) => message.id !== optimisticId));
      if (!bodyRef.current) {
        setBody(messageBody);
        bodyRef.current = messageBody;
      }
      setError("Message could not be sent. Check your connection and try again.");
    }
  }

  return (
    <>
      <section className="message-thread" aria-label={`Conversation with ${creatorName}`} aria-live="polite">
        {messages.length ? messages.map((message) => (
          <MessageBubble key={message.id} message={message} userId={userId} />
        )) : <p className="thread-empty">Your messages to {creatorName} are private. Start the conversation below.</p>}
        <div ref={endRef} />
      </section>
      <form onSubmit={submit} className="message-compose">
        <div className="message-input-wrap">
          <textarea
            ref={textareaRef}
            name="body"
            value={body}
            onChange={(event) => {
              bodyRef.current = event.target.value;
              setBody(event.target.value);
            }}
            maxLength={3000}
            placeholder={`Message ${creatorName}…`}
            aria-label="Message"
            required
          />
          <span className="message-character-count">{body.length}/3000</span>
        </div>
        <button type="submit" className="button button-dark" aria-label="Send message" disabled={!body.trim()}>
          <Send size={16} />
          Send
        </button>
      </form>
      {error && <p className="message-compose-error" role="alert">{error}</p>}
    </>
  );
}
