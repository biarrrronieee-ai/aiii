import { LoaderCircle } from "lucide-react";

export default function ConversationLoading() {
  return (
    <main className="social-page conversation-page conversation-loading" role="status" aria-label="Opening conversation" aria-busy="true">
      <div className="conversation-loading-label"><LoaderCircle className="spin" size={16} /> Opening conversation…</div>
      <div className="conversation-heading">
        <span className="conversation-avatar conversation-skeleton" />
        <div className="conversation-skeleton-title" />
      </div>
      <section className="message-thread conversation-skeleton-thread" aria-hidden="true">
        <span className="conversation-skeleton-bubble incoming" />
        <span className="conversation-skeleton-bubble outgoing" />
        <span className="conversation-skeleton-bubble incoming short" />
      </section>
      <div className="message-compose conversation-skeleton-compose" aria-hidden="true">
        <span />
        <i />
      </div>
    </main>
  );
}
