"use client";

import { useState } from "react";
import { createProject } from "@/app/actions";
import { Plus, X } from "lucide-react";

export function NewProjectForm({ variant = "button" }: { variant?: "button" | "card" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={variant === "card" ? "project-add-card" : "button button-dark"} onClick={() => setOpen(true)}>
        {variant === "card" ? <><span className="add-symbol">+</span><strong>Start a new story</strong><small>A blank page is full of possibility.</small></> : <><Plus size={16} /> New project</>}
      </button>
      {open && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="new-project-title">
            <button type="button" className="modal-close" aria-label="Close dialog" onClick={() => setOpen(false)}><X size={18} /></button>
            <span className="eyebrow">A new world awaits</span>
            <h2 id="new-project-title" className="modal-title">Start a story</h2>
            <p className="muted-copy">Give your next big idea a home. You can change these details later.</p>
            <form action={createProject} className="form-stack modal-form">
              <label className="field"><span>Project title</span><input name="title" placeholder="The name of your story" autoFocus required minLength={2} maxLength={80} /></label>
              <label className="field"><span>Short description <i>Optional</i></span><textarea name="description" rows={3} maxLength={500} placeholder="What is this story about?" /></label>
              <label className="field"><span>Genre</span>
                <select name="genre" defaultValue="Fantasy">
                  {["Fantasy", "Romance", "Action", "Drama", "Sci-fi", "Slice of life", "Mystery", "Other"].map((genre) => <option key={genre}>{genre}</option>)}
                </select>
              </label>
              <button className="button button-dark button-wide" type="submit">Create project <span aria-hidden>→</span></button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
