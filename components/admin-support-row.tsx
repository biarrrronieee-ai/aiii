import { Send } from "lucide-react";
import { replyToSupportRequest } from "@/app/actions";
import { PendingSubmitButton } from "@/components/pending-submit-button";

export function AdminSupportRow({
  request,
  displayName,
  email,
}: {
  request: {
    id: string;
    category: string;
    subject: string;
    message: string;
    created_at: string;
  };
  displayName: string;
  email: string;
}) {
  return (
    <article className="support-request admin-support-request">
      <div className="support-request-heading">
        <div><span className="eyebrow">{request.category} · {displayName}</span><h3>{request.subject}</h3></div>
        {email ? <a className="support-email" href={`mailto:${email}?subject=${encodeURIComponent(`Re: ${request.subject}`)}`}>{email}</a> : <span className="support-email">No email on file</span>}
      </div>
      <p className="support-message">{request.message}</p>
      <small>Received {new Date(request.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</small>
      <form action={replyToSupportRequest} className="form-stack admin-support-reply">
        <input type="hidden" name="request_id" value={request.id} />
        <label className="field"><span>Reply in the app</span><textarea name="reply" rows={4} required minLength={2} maxLength={5000} placeholder="Write a helpful response. The member will see it on their Support page." /></label>
        <PendingSubmitButton className="button button-dark button-small" pendingLabel="Saving reply…"><Send size={14} aria-hidden="true" />Send reply</PendingSubmitButton>
      </form>
    </article>
  );
}
