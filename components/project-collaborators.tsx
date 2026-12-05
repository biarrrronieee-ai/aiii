"use client";

import { useState } from "react";
import { Copy, Link2, Loader2, Trash2, UserPlus } from "lucide-react";
import { createCollabRoomInvite, createProjectInvite, removeProjectCollaborator } from "@/app/actions";

type Collaborator = { user_id: string; display_name: string; role: "script_only" | "canvas_edit" };
type InviteRole = "script_only" | "canvas_edit" | "artist" | "viewer";

export function ProjectCollaborators({ projectId, collaborators }: { projectId: string; collaborators: Collaborator[] }) {
  const [role, setRole] = useState<InviteRole>("artist");
  const [inviteUrl, setInviteUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function createInvite() {
    setBusy(true);
    setError("");
    setCopied(false);
    const result = role === "script_only" || role === "canvas_edit"
      ? await createProjectInvite(projectId, role)
      : await createCollabRoomInvite(projectId, role);
    if ("error" in result) {
      setError(result.error);
      setBusy(false);
      return;
    }
    setInviteUrl(result.inviteUrl);
    setBusy(false);
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setError("");
    } catch {
      setError("Copy isn’t available in this browser. Select and copy the link.");
    }
  }

  async function remove(userId: string) {
    setRemovingId(userId);
    setError("");
    const result = await removeProjectCollaborator(projectId, userId);
    if (result.error) {
      setError(result.error);
      setRemovingId("");
      return;
    }
    window.location.reload();
  }

  return (
    <section className="collaborator-panel" aria-labelledby="collaborator-heading">
      <div className="collaborator-panel-heading">
        <span className="collaborator-icon"><UserPlus size={16} /></span>
        <div><h2 id="collaborator-heading">Collaborators</h2><p>Invite a writer, artist, or viewer to this project.</p></div>
      </div>
      <label className="collaborator-role-field">
        <span>Permission</span>
        <select value={role} onChange={(event) => setRole(event.target.value as typeof role)}>
          <option value="script_only">Script only · write and dialogue</option>
          <option value="canvas_edit">Canvas edit · artwork only</option>
          <option value="artist">Artist · live canvas editing</option>
          <option value="viewer">Viewer · view only</option>
        </select>
      </label>
      <button type="button" className="button button-quiet collaborator-create" onClick={() => void createInvite()} disabled={busy}>
        {busy ? <Loader2 className="spin" size={14} /> : <Link2 size={14} />} Create invite link
      </button>
      <p className="collaborator-note">{role === "script_only" || role === "canvas_edit" ? "This one-time link expires in 7 days." : "This room link can be shared until its 7-day expiration."}</p>
      {inviteUrl && <div className="collaborator-invite-link"><input aria-label="New invite link" readOnly value={inviteUrl} /><button type="button" onClick={() => void copyInvite()} aria-label="Copy invite link"><Copy size={14} /></button><small>{copied ? "Copied" : "Share this link privately"}</small></div>}
      {collaborators.length > 0 && (
        <ul className="collaborator-list">
          {collaborators.map((collaborator) => (
            <li key={collaborator.user_id}>
              <span><strong>{collaborator.display_name}</strong><small>{collaborator.role === "script_only" ? "Script only" : "Canvas edit"}</small></span>
              <button type="button" onClick={() => void remove(collaborator.user_id)} disabled={removingId === collaborator.user_id} aria-label={`Remove ${collaborator.display_name}`}>
                {removingId === collaborator.user_id ? <Loader2 className="spin" size={14} /> : <Trash2 size={14} />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="collaborator-error" role="alert">{error}</p>}
    </section>
  );
}
