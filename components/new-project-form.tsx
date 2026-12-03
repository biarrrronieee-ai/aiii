"use client";

import { useState } from "react";
import { createProject } from "@/app/actions";
import { Plus, X } from "lucide-react";
import { PendingSubmitButton } from "@/components/pending-submit-button";

export function NewProjectForm({ variant = "button" }: { variant?: "button" | "card" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={variant === "card" ? "project-add-card" : "button button-dark"} onClick={() => setOpen(true)}>
        {variant === "card" ? <><span className="add-symbol">+</span><strong>Create project</strong><small>Add a manga or manhwa project.</small></> : <><Plus size={16} /> New project</>}
      </button>
      {open && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="new-project-title">
            <button type="button" className="modal-close" aria-label="Close dialog" onClick={() => setOpen(false)}><X size={18} /></button>
            <span className="eyebrow">New project</span>
            <h2 id="new-project-title" className="modal-title">Create project</h2>
            <p className="muted-copy">Enter the project details. You can edit them later.</p>
            <form action={createProject} className="form-stack modal-form">
              <label className="field"><span>Project title</span><input name="title" placeholder="The name of your story" autoFocus required minLength={2} maxLength={80} /></label>
              <label className="field"><span>Short description <i>Optional</i></span><textarea name="description" rows={3} maxLength={500} placeholder="What is this story about?" /></label>
              <label className="field"><span>Genre</span>
                <select name="genre" defaultValue="Fantasy">
                  {["Fantasy", "Romance", "Action", "Drama", "Sci-fi", "Slice of life", "Mystery", "Other"].map((genre) => <option key={genre}>{genre}</option>)}
                </select>
              </label>
              <PendingSubmitButton className="button button-dark button-wide" pendingLabel="Creating project…"><Plus size={15} aria-hidden="true" />Create project</PendingSubmitButton>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
