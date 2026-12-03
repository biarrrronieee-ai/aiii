"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, ImagePlus, MessageCircle, Smile, X } from "lucide-react";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
};

const welcomeMessage: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content: "Hi! I’m your Studio Assistant. What can I help you create today?",
  createdAt: 0,
};

export function FloatingChatWidget({ enabled, authenticated }: { enabled: boolean; authenticated: boolean }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(1);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending, open]);

  function toggleChat() {
    setOpen((isOpen) => !isOpen);
    setUnread(0);
  }

  async function handleSendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content || pending || !authenticated || !enabled) return;

    const updatedMessages = [...messages, { id: crypto.randomUUID(), role: "user" as const, content, createdAt: Date.now() }];
    setMessages(updatedMessages);
    setInput("");
    setError("");
    setPending(true);

    try {
      const response = await fetch("/api/support-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: updatedMessages.filter((message) => message.id !== "welcome").slice(-10)
            .map(({ role, content: messageContent }) => ({ role, content: messageContent })),
        }),
      });
      const result = await response.json() as { reply?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "The assistant couldn’t reply. Please try again.");
      const reply = result.reply?.trim();
      if (!reply) throw new Error("The assistant returned an empty reply. Please try again.");
      setMessages((current) => [...current, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: reply,
        createdAt: Date.now(),
      }]);
      if (!open) setUnread((count) => count + 1);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "The assistant couldn’t reply. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="floating-chat">
      {open && (
        <section className="floating-chat-window" aria-label="Studio support chat">
          <header className="floating-chat-header">
            <span className="floating-chat-avatar"><Bot size={17} aria-hidden="true" /><i /></span>
            <div className="floating-chat-heading">
              <strong>Studio Support <span>/ AI Assistant</span></strong>
              <small><i /> Active now</small>
            </div>
            <button type="button" className="floating-chat-close" onClick={toggleChat} aria-label="Close chat"><X size={17} /></button>
          </header>

          <div className="floating-chat-messages" aria-live="polite" aria-relevant="additions text">
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const grouped = previous?.role === message.role;
              return (
                <article className={`floating-chat-message ${message.role}${grouped ? " grouped" : ""}`} key={message.id}>
                  {message.role === "assistant" && (
                    grouped
                      ? <span className="floating-chat-avatar-spacer" aria-hidden="true" />
                      : <span className="floating-chat-message-avatar"><Bot size={12} aria-hidden="true" /></span>
                  )}
                  <div className="floating-chat-message-content">
                    <p>{message.content}</p>
                    <time dateTime={message.createdAt ? new Date(message.createdAt).toISOString() : undefined}>
                      {message.createdAt ? new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : ""}
                    </time>
                  </div>
                </article>
              );
            })}
            {pending && (
              <div className="floating-chat-message assistant" role="status" aria-label="Assistant is typing">
                <span className="floating-chat-message-avatar"><Bot size={12} aria-hidden="true" /></span>
                <div className="floating-chat-typing"><i /><i /><i /></div>
              </div>
            )}
            {error && <p className="floating-chat-error" role="alert">{error}</p>}
            <div ref={bottomRef} />
          </div>

          {!authenticated ? (
            <div className="floating-chat-gate">
              <p>Sign in to chat with Studio Support.</p>
              <div><Link href="/login">Sign in</Link><Link href="/signup">Create account</Link></div>
            </div>
          ) : !enabled ? (
            <p className="floating-chat-notice">Support chat is temporarily unavailable. Please try again later.</p>
          ) : (
            <form className="floating-chat-compose" onSubmit={handleSendMessage}>
              <div className="floating-chat-compose-row">
                <button type="button" className="floating-chat-tool" aria-label="Add emoji" title="Add emoji" onClick={() => setShowEmojiPicker((value) => !value)}>
                  <Smile size={17} />
                </button>
                <button type="button" className="floating-chat-tool" aria-label="Attachments are not available in support chat" title="Attachments are not available in support chat" disabled>
                  <ImagePlus size={16} />
                </button>
                <label className="visually-hidden" htmlFor="floating-chat-input">Message</label>
                <input id="floating-chat-input" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Aa" maxLength={1200} disabled={pending} />
                <button type="submit" className="floating-chat-send" aria-label="Send message" disabled={pending || !input.trim()}>
                  <MessageCircle size={16} />
                </button>
              </div>
              {showEmojiPicker && (
                <div className="floating-chat-emoji-picker" aria-label="Choose an emoji">
                  {["🙂", "✨", "🎨", "💬", "❤️"].map((emoji) => (
                    <button type="button" key={emoji} onClick={() => { setInput((value) => `${value}${emoji}`); setShowEmojiPicker(false); }}>
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </form>
          )}
        </section>
      )}
      <button type="button" className="floating-chat-toggle" onClick={toggleChat} aria-label={open ? "Close support chat" : "Open support chat"} aria-expanded={open}>
        {open ? <X size={21} /> : <MessageCircle size={22} />}
        {!open && unread > 0 && <span className="floating-chat-unread" aria-label={`${unread} unread message${unread === 1 ? "" : "s"}`}>{unread}</span>}
      </button>
    </div>
  );
}
