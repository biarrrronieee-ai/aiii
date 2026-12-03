"use client";

import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { ArrowUp, Bot, MessageCircle, RotateCcw, Sparkles } from "lucide-react";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

const welcomeMessage: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content: "Hi! How can I help? / Kumusta! Paano ako makakatulong?",
};

const quickQuestions = [
  { english: "How do I publish a chapter?", filipino: "Paano mag-publish ng chapter?" },
  { english: "How do I reset my password?", filipino: "Paano i-reset ang password?" },
  { english: "Can I message a creator?", filipino: "Maaari ba akong mag-message sa creator?" },
];

export function SupportAssistant({ enabled }: { enabled: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [connectionIssue, setConnectionIssue] = useState(false);
  const [connected, setConnected] = useState(false);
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
      if (!response.ok) throw new Error(result.error || "The assistant couldn’t reply. Please try again. / Hindi makasagot ang assistant. Subukan muli.");
      const reply = result.reply;
      if (!reply) throw new Error("The assistant returned an empty reply. Please try again. / Walang natanggap na sagot. Subukan muli.");
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: "assistant", content: reply }]);
      setConnectionIssue(false);
      setConnected(true);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "The assistant couldn’t reply. Please try again. / Hindi makasagot ang assistant. Subukan muli.");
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
          <div className="support-assistant-name"><h2 id="support-assistant-title">Studio support</h2><span className="support-ai-badge">AI</span></div>
        </div>
        <span className={`support-online${!enabled || connectionIssue ? " unavailable" : connected ? " ready" : " configured"}`}><i />{!enabled ? "Setup needed · Kailangan i-set up" : connectionIssue ? "Connection error · Error sa koneksyon" : connected ? "Connected · Konektado" : "Configured · Naka-set up"}</span>
        <button className="support-new-chat" type="button" onClick={startNewChat} disabled={pending} aria-label="Start a new chat · Magsimula ng bagong chat" title="Start a new chat · Magsimula ng bagong chat">
          <RotateCcw size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="support-chat-messages" aria-live="polite" aria-relevant="additions text">
        {messages.map((message) => (
          <article className={`support-chat-message ${message.role}`} key={message.id}>
            {message.role === "assistant" && <span className="support-message-avatar"><Bot size={14} aria-hidden="true" /></span>}
            <p>{message.content}</p>
          </article>
        ))}
        {pending && (
          <div className="support-chat-message assistant" role="status" aria-label="Assistant is typing · Nagta-type ang assistant">
            <span className="support-message-avatar"><Bot size={14} aria-hidden="true" /></span>
            <div className="support-typing"><i /><i /><i /></div>
          </div>
        )}
        {error && <p className="support-chat-error" role="alert">{error} <a href="#support-tab-contact" onClick={openContactTab}>Contact support · Makipag-ugnayan</a></p>}
        <div ref={bottomRef} />
      </div>

      {messages.length === 1 && enabled && (
        <div className="support-quick-questions" aria-label="Suggested questions">
          {quickQuestions.map((question) => (
            <button type="button" key={question.english} onClick={() => void sendMessage(`${question.english}\n${question.filipino}`)} disabled={pending}>
              <span className="support-quick-question-title"><MessageCircle size={13} aria-hidden="true" />{question.english}</span>
              <small lang="fil">{question.filipino}</small>
            </button>
          ))}
        </div>
      )}

      {!enabled ? (
        <div className="support-ai-unavailable" role="status">
          <p>AI setup required: set <code>OPENAI_API_KEY</code> in Vercel and redeploy. / Kailangan i-set up ang AI: itakda ang <code>OPENAI_API_KEY</code> sa Vercel at mag-deploy muli.</p>
          <a href="#support-tab-contact" onClick={openContactTab}>Contact support · Makipag-ugnayan</a>
        </div>
      ) : (
        <form className="support-chat-compose" onSubmit={handleSubmit}>
          <label className="visually-hidden" htmlFor="support-chat-input">Your message · Mensahe mo</label>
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
            placeholder="Message us · Magpadala ng mensahe"
            maxLength={1200}
            rows={1}
            disabled={pending}
          />
          <button type="submit" aria-label="Send message" disabled={pending || !input.trim()}>
            <ArrowUp size={17} aria-hidden="true" />
          </button>
        </form>
      )}
      <p className="support-chat-privacy">AI can make mistakes. Don’t share passwords. / Maaaring magkamali ang AI. Huwag ibahagi ang password.</p>
    </section>
  );
}
