"use client";

import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { ArrowUp, Bot, RotateCcw, Sparkles } from "lucide-react";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

const welcomeMessage: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content: "Hi! I’m the Studio support assistant. Ask me about getting started, creating a project, publishing, or reading stories.",
};

const quickQuestions = [
  "How do I publish a chapter?",
  "How do I reset my password?",
  "Can I message a creator?",
];

export function SupportAssistant({ enabled }: { enabled: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [connectionIssue, setConnectionIssue] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending]);

  async function sendMessage(rawMessage: string) {
    const content = rawMessage.trim();
    if (!content || pending || !enabled) return;

    const updatedMessages = [...messages, { id: crypto.randomUUID(), role: "user" as const, content }];
    setMessages(updatedMessages);
    setInput("");
    setError("");
    setPending(true);

    try {
      const response = await fetch("/api/support-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: updatedMessages
            .filter((message) => message.id !== "welcome")
            .slice(-10)
            .map(({ role, content: messageContent }) => ({ role, content: messageContent })),
        }),
      });
      const result = await response.json() as { reply?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "The assistant couldn’t reply. Please try again.");
      const reply = result.reply;
      if (!reply) throw new Error("The assistant returned an empty reply. Please try again.");
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: "assistant", content: reply }]);
      setConnectionIssue(false);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "The assistant couldn’t reply. Please try again.");
      setConnectionIssue(true);
    } finally {
      setPending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  function startNewChat() {
    if (pending) return;
    setMessages([welcomeMessage]);
    setInput("");
    setError("");
  }

  function openContactTab(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    document.getElementById("support-tab-contact")?.click();
  }

  return (
    <section className="support-assistant" aria-labelledby="support-assistant-title">
      <header className="support-assistant-header">
        <span className="support-assistant-avatar"><Sparkles size={17} aria-hidden="true" /></span>
        <div className="support-assistant-title">
          <div className="support-assistant-name"><h2 id="support-assistant-title">Studio support</h2><span className="support-ai-badge">AI ASSISTANT</span></div>
          <p>Here to help you get unstuck</p>
        </div>
        <span className={`support-online${enabled && !connectionIssue ? "" : " unavailable"}`}><i />{!enabled ? "Not configured" : connectionIssue ? "Connection issue" : "Online"}</span>
        <button className="support-new-chat" type="button" onClick={startNewChat} disabled={pending} aria-label="Start a new chat" title="Start a new chat">
          <RotateCcw size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="support-chat-messages" aria-live="polite" aria-relevant="additions text">
        <div className="support-chat-day">TODAY</div>
        {messages.map((message) => (
          <article className={`support-chat-message ${message.role}`} key={message.id}>
            {message.role === "assistant" && <span className="support-message-avatar"><Bot size={14} aria-hidden="true" /></span>}
            <p>{message.content}</p>
          </article>
        ))}
        {pending && (
          <div className="support-chat-message assistant" role="status" aria-label="Assistant is typing">
            <span className="support-message-avatar"><Bot size={14} aria-hidden="true" /></span>
            <div className="support-typing"><i /><i /><i /></div>
          </div>
        )}
        {error && <p className="support-chat-error" role="alert">{error} <a href="#support-tab-contact" onClick={openContactTab}>Contact the support team</a></p>}
        <div ref={bottomRef} />
      </div>

      {messages.length === 1 && enabled && (
        <div className="support-quick-questions" aria-label="Suggested questions">
          {quickQuestions.map((question) => (
            <button type="button" key={question} onClick={() => void sendMessage(question)} disabled={pending}>{question}</button>
          ))}
        </div>
      )}

      {!enabled ? (
        <div className="support-ai-unavailable" role="status">
          <p>The AI assistant isn’t configured for this deployment. Add <code>OPENAI_API_KEY</code> in Vercel’s Environment Variables, then redeploy.</p>
          <a href="#support-tab-contact" onClick={openContactTab}>Contact the support team</a>
        </div>
      ) : (
        <form className="support-chat-compose" onSubmit={handleSubmit}>
          <label className="visually-hidden" htmlFor="support-chat-input">Your message</label>
          <textarea
            id="support-chat-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Ask us anything..."
            maxLength={1200}
            rows={1}
            disabled={pending}
          />
          <button type="submit" aria-label="Send message" disabled={pending || !input.trim()}>
            <ArrowUp size={17} aria-hidden="true" />
          </button>
          <small>Enter to send · Shift + Enter for a new line</small>
        </form>
      )}
      <p className="support-chat-privacy">AI responses can be inaccurate. Don’t include passwords or sensitive information. <a href="#support-tab-contact" onClick={openContactTab}>Talk to a person</a></p>
    </section>
  );
}
