"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Loader2, X } from "lucide-react";
import { cancelScheduledChapter, scheduleChapterReleases } from "@/app/actions";

type Chapter = { id: string; chapter_number: number; title: string; status: string; scheduled_at: string | null };

function defaultReleaseTime() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setMinutes(0, 0, 0);
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

export function ScheduleReleases({ projectId, chapters }: { projectId: string; chapters: Chapter[] }) {
  const router = useRouter();
  const drafts = chapters.filter((chapter) => chapter.status === "draft");
  const scheduledDrafts = drafts.filter((chapter): chapter is Chapter & { scheduled_at: string } => Boolean(chapter.scheduled_at));
  const [selectedIds, setSelectedIds] = useState<string[]>(drafts.slice(0, 5).map((chapter) => chapter.id));
  const [firstRelease, setFirstRelease] = useState(defaultReleaseTime);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function toggleChapter(chapterId: string, checked: boolean) {
    setError("");
    setMessage("");
    if (checked && selectedIds.length >= 5) {
      setError("Schedule up to five chapters at a time.");
      return;
    }
    setSelectedIds((current) => checked ? [...current, chapterId] : current.filter((id) => id !== chapterId));
  }

  async function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const date = new Date(firstRelease);
    if (!selectedIds.length || !Number.isFinite(date.getTime())) {
      setError("Choose at least one chapter and a release time.");
      setBusy(false);
      return;
    }
    const result = await scheduleChapterReleases(projectId, selectedIds, date.toISOString());
    if (result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    setMessage(`${result.scheduledCount} weekly release${result.scheduledCount === 1 ? "" : "s"} scheduled.`);
    setBusy(false);
    router.refresh();
  }

  async function cancel(chapterId: string) {
    setBusy(true);
    setError("");
    const result = await cancelScheduledChapter(chapterId);
    if (result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    setMessage("Scheduled release canceled.");
    router.refresh();
    setBusy(false);
  }

  return (
    <section className="schedule-panel" aria-labelledby="schedule-heading">
      <div className="schedule-panel-heading"><span><CalendarClock size={16} /></span><div><h2 id="schedule-heading">Release schedule</h2><p>Plan a weekly buffer of up to five chapters.</p></div></div>
      {drafts.length ? (
        <form className="schedule-form" onSubmit={(event) => void schedule(event)}>
          <fieldset disabled={busy}>
            <legend>Choose draft chapters</legend>
            {drafts.map((chapter) => (
              <label className="schedule-chapter" key={chapter.id}>
                <input type="checkbox" checked={selectedIds.includes(chapter.id)} onChange={(event) => toggleChapter(chapter.id, event.target.checked)} />
                <span>Chapter {chapter.chapter_number}: {chapter.title}{chapter.scheduled_at && <small> · Scheduled {new Date(chapter.scheduled_at).toLocaleString()}</small>}</span>
              </label>
            ))}
          </fieldset>
          <label className="schedule-date"><span>First release</span><input type="datetime-local" value={firstRelease} onChange={(event) => setFirstRelease(event.target.value)} disabled={busy} /></label>
          <p className="schedule-weekly-note">The next selected chapters release every 7 days, in the order selected.</p>
          <button type="submit" className="button button-quiet schedule-submit" disabled={busy || selectedIds.length === 0}>
            {busy ? <Loader2 className="spin" size={14} /> : <CalendarClock size={14} />} Schedule weekly
          </button>
        </form>
      ) : <p className="schedule-empty">Add a draft chapter to start a release buffer.</p>}
      {scheduledDrafts.length > 0 && (
        <div className="scheduled-list">
          <strong>Scheduled</strong>
          {scheduledDrafts.map((chapter) => (
            <div className="scheduled-item" key={chapter.id}>
              <span>{chapter.title}<small>{new Date(chapter.scheduled_at).toLocaleString()}</small></span>
              <button type="button" onClick={() => void cancel(chapter.id)} disabled={busy} aria-label={`Cancel ${chapter.title} schedule`}><X size={14} /></button>
            </div>
          ))}
        </div>
      )}
      {error && <p className="schedule-error" role="alert">{error}</p>}
      {message && <p className="schedule-success" role="status">{message}</p>}
    </section>
  );
}
