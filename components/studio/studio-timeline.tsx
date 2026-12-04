"use client";

import Link from "next/link";
import { memo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, Plus } from "lucide-react";
import { addChapter, addPage } from "@/app/actions";

type TimelinePage = { id: string; page_number: number; artwork_path: string | null; pending?: boolean };
type TimelineChapter = { id: string; chapter_number: number; title: string; pages: TimelinePage[]; pending?: boolean };

const TimelineCard = memo(function TimelineCard({ page, active, projectId }: { page: TimelinePage; active: boolean; projectId: string }) {
  const contents = <><span className="studio-timeline-thumb"><i /><i /><i /></span><strong>Page {page.page_number}</strong>{page.pending && <small>Saving…</small>}</>;
  return page.pending
    ? <div className="studio-timeline-card is-pending" aria-label={`Page ${page.page_number}, saving`}>{contents}</div>
    : <Link className={`studio-timeline-card${active ? " is-active" : ""}`} href={`/studio/${projectId}?page=${page.id}`} scroll={false} aria-current={active ? "page" : undefined}>{contents}</Link>;
});

export function StudioTimeline({
  projectId,
  chapters: initialChapters,
  activeChapterId,
  activePageId,
  canCreate,
}: {
  projectId: string;
  chapters: TimelineChapter[];
  activeChapterId: string;
  activePageId: string;
  canCreate: boolean;
}) {
  const router = useRouter();
  const [chapters, setChapters] = useState(initialChapters);
  const [activeId, setActiveId] = useState(activeChapterId);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const activeChapter = chapters.find((chapter) => chapter.id === activeId) ?? chapters[0];

  async function createPage() {
    if (!activeChapter || inFlight.current) return;
    inFlight.current = true;
    const id = crypto.randomUUID();
    const pageNumber = activeChapter.pages.reduce((max, page) => Math.max(max, page.page_number), 0) + 1;
    setError("");
    setChapters((current) => current.map((chapter) => chapter.id === activeChapter.id
      ? { ...chapter, pages: [...chapter.pages, { id, page_number: pageNumber, artwork_path: null, pending: true }] }
      : chapter));
    try {
      const result = await addPage(activeChapter.id, projectId, id);
      if (result.error) throw new Error(result.error);
      setChapters((current) => current.map((chapter) => chapter.id === activeChapter.id
        ? { ...chapter, pages: chapter.pages.map((page) => page.id === id ? { ...page, pending: false } : page) }
        : chapter));
      router.push(`/studio/${projectId}?page=${id}`, { scroll: false });
    } catch (cause) {
      setChapters((current) => current.map((chapter) => chapter.id === activeChapter.id
        ? { ...chapter, pages: chapter.pages.filter((page) => page.id !== id) }
        : chapter));
      setError(cause instanceof Error ? cause.message : "Unable to add a page.");
    } finally {
      inFlight.current = false;
    }
  }

  async function createChapter() {
    if (inFlight.current) return;
    inFlight.current = true;
    const chapterId = crypto.randomUUID();
    const pageId = crypto.randomUUID();
    const chapterNumber = chapters.reduce((max, chapter) => Math.max(max, chapter.chapter_number), 0) + 1;
    setError("");
    setChapters((current) => [...current, {
      id: chapterId,
      chapter_number: chapterNumber,
      title: `Chapter ${chapterNumber}`,
      pending: true,
      pages: [{ id: pageId, page_number: 1, artwork_path: null, pending: true }],
    }]);
    setActiveId(chapterId);
    try {
      const result = await addChapter(projectId, chapterId, pageId);
      if (result.error) throw new Error(result.error);
      setChapters((current) => current.map((chapter) => chapter.id === chapterId
        ? { ...chapter, pending: false, pages: chapter.pages.map((page) => ({ ...page, pending: false })) }
        : chapter));
      router.push(`/studio/${projectId}?page=${pageId}`, { scroll: false });
    } catch (cause) {
      setChapters((current) => current.filter((chapter) => chapter.id !== chapterId));
      setActiveId(activeChapterId);
      setError(cause instanceof Error ? cause.message : "Unable to add a chapter.");
    } finally {
      inFlight.current = false;
    }
  }

  if (!activeChapter) return null;
  return (
    <section className="studio-timeline" aria-label="Chapter page timeline">
      <div className="studio-chapter-switcher">
        <span>CHAPTERS</span>
        {chapters.map((chapter) => (
          <button type="button" className={chapter.id === activeChapter.id ? "is-active" : ""} key={chapter.id} onClick={() => {
            setActiveId(chapter.id);
            const firstPage = chapter.pages[0];
            if (firstPage && !firstPage.pending) router.push(`/studio/${projectId}?page=${firstPage.id}`, { scroll: false });
          }}>
            Ch. {chapter.chapter_number}
          </button>
        ))}
        {canCreate && <button type="button" className="studio-add-chapter" onClick={() => void createChapter()}><Plus size={14} /> Chapter</button>}
      </div>
      <div className="studio-timeline-track">
        {activeChapter.pages.map((page) => <TimelineCard key={page.id} page={page} active={page.id === activePageId} projectId={projectId} />)}
        {canCreate && <button type="button" className="studio-timeline-add" onClick={() => void createPage()} aria-label="Add page"><FilePlus2 size={20} /><span>Add page</span></button>}
      </div>
      {error && <p className="studio-timeline-error" role="alert">{error}</p>}
    </section>
  );
}
