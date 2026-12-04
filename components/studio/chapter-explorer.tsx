"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useEffect, useRef, useState } from "react";
import { BookOpen, FilePlus2, Plus } from "lucide-react";
import { addChapter, addPage } from "@/app/actions";
import { notifyPwaSnackbar } from "@/lib/pwa-notifications";

type ExplorerPage = {
  id: string;
  page_number: number;
  artwork_path: string | null;
  pending?: boolean;
};

type ExplorerChapter = {
  id: string;
  chapter_number: number;
  title: string;
  status: string;
  pages: ExplorerPage[];
  pending?: boolean;
};

type Props = {
  projectId: string;
  projectTitle: string;
  projectDescription: string | null;
  chapters: ExplorerChapter[];
  activeChapterId: string;
  activePageId: string;
  canCreate: boolean;
};

const ExplorerPageLink = memo(function ExplorerPageLink({
  page,
  active,
  href,
}: {
  page: ExplorerPage;
  active: boolean;
  href: string;
}) {
  return (
    <Link
      href={href}
      className={`explorer-page-link${active ? " active" : ""}${page.pending ? " is-pending" : ""}`}
      aria-current={active ? "page" : undefined}
      aria-disabled={page.pending || undefined}
      aria-label={`Page ${page.page_number}${page.pending ? ", syncing" : ""}`}
      scroll={false}
      onClick={page.pending ? (event) => event.preventDefault() : undefined}
    >
      <span className="explorer-page-thumb"><BookOpen size={15} /></span>
      <span>Page {String(page.page_number).padStart(2, "0")}</span>
      {page.pending && <small>Syncing</small>}
    </Link>
  );
});

export function ChapterExplorer({ projectId, projectTitle, projectDescription, chapters: initialChapters, activeChapterId, activePageId, canCreate }: Props) {
  const router = useRouter();
  const [chapters, setChapters] = useState(initialChapters);
  const [error, setError] = useState("");
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const inFlight = useRef(new Set<string>());

  useEffect(() => setChapters(initialChapters), [initialChapters]);

  async function createPage(chapterId: string) {
    if (inFlight.current.has(chapterId)) return;
    inFlight.current.add(chapterId);
    const pageId = crypto.randomUUID();
    const target = chapters.find((chapter) => chapter.id === chapterId);
    if (!target) {
      inFlight.current.delete(chapterId);
      return;
    }
    const pageNumber = target.pages.reduce((maximum, page) => Math.max(maximum, page.page_number), 0) + 1;
    setError("");
    setPendingIds((current) => new Set(current).add(chapterId));
    setChapters((current) => current.map((chapter) => chapter.id === chapterId
      ? { ...chapter, pages: [...chapter.pages, { id: pageId, page_number: pageNumber, artwork_path: null, pending: true }] }
      : chapter));

    try {
      const result = await addPage(chapterId, projectId, pageId);
      if (result.error) throw new Error(result.error);
      setChapters((current) => current.map((chapter) => chapter.id === chapterId
        ? { ...chapter, pages: chapter.pages.map((page) => page.id === pageId ? { ...page, pending: false } : page) }
        : chapter));
      notifyPwaSnackbar("Page added");
      router.push(`/studio/${projectId}?page=${pageId}`, { scroll: false });
    } catch (cause) {
      setChapters((current) => current.map((chapter) => chapter.id === chapterId
        ? { ...chapter, pages: chapter.pages.filter((page) => page.id !== pageId) }
        : chapter));
      setError(cause instanceof Error ? cause.message : "Unable to add a page. Please try again.");
    } finally {
      setPendingIds((current) => {
        const next = new Set(current);
        next.delete(chapterId);
        return next;
      });
      inFlight.current.delete(chapterId);
    }
  }

  async function createChapter() {
    if (inFlight.current.has("new-chapter")) return;
    inFlight.current.add("new-chapter");
    const chapterId = crypto.randomUUID();
    const pageId = crypto.randomUUID();
    const chapterNumber = chapters.reduce((maximum, chapter) => Math.max(maximum, chapter.chapter_number), 0) + 1;
    const optimisticChapter: ExplorerChapter = {
      id: chapterId,
      chapter_number: chapterNumber,
      title: `Chapter ${chapterNumber}`,
      status: "draft",
      pending: true,
      pages: [{ id: pageId, page_number: 1, artwork_path: null, pending: true }],
    };
    setError("");
    setPendingIds((current) => new Set(current).add("new-chapter"));
    setChapters((current) => [...current, optimisticChapter]);

    try {
      const result = await addChapter(projectId, chapterId, pageId);
      if (result.error) throw new Error(result.error);
      setChapters((current) => current.map((chapter) => chapter.id === chapterId
        ? { ...chapter, pending: false, pages: chapter.pages.map((page) => ({ ...page, pending: false })) }
        : chapter));
      notifyPwaSnackbar("Chapter added");
      router.push(`/studio/${projectId}?page=${pageId}`, { scroll: false });
    } catch (cause) {
      setChapters((current) => current.filter((chapter) => chapter.id !== chapterId));
      setError(cause instanceof Error ? cause.message : "Unable to add a chapter. Please try again.");
    } finally {
      setPendingIds((current) => {
        const next = new Set(current);
        next.delete("new-chapter");
        return next;
      });
      inFlight.current.delete("new-chapter");
    }
  }

  return (
    <aside className="chapter-sidebar" id="chapter-navigation" aria-label="Chapter and page explorer">
      <div className="chapter-sidebar-heading">
        <span className="eyebrow">Your story</span>
        <h2>{projectTitle}</h2>
        <p>{projectDescription || "A story in the making."}</p>
      </div>
      <div className="chapter-list-head"><span>CHAPTERS</span><span>{chapters.length.toString().padStart(2, "0")}</span></div>
      <div className="chapter-list">
        {chapters.map((chapter) => (
          <section className={`chapter-item${activeChapterId === chapter.id ? " chapter-active" : ""}`} key={chapter.id}>
            <Link
              href={`/studio/${projectId}?page=${chapter.pages[0]?.id ?? activePageId}`}
              scroll={false}
              aria-current={activeChapterId === chapter.id ? "true" : undefined}
              aria-disabled={chapter.pending || undefined}
              className="chapter-explorer-link"
              onClick={chapter.pending ? (event) => event.preventDefault() : undefined}
            >
              <span className="chapter-number">{String(chapter.chapter_number).padStart(2, "0")}</span>
              <span className="chapter-title">{chapter.title}<small>{chapter.pages.length} page{chapter.pages.length === 1 ? "" : "s"}</small></span>
              {chapter.pending && <small>Syncing</small>}
              <i className={`chapter-state ${chapter.status === "published" ? "chapter-state-live" : ""}`} />
            </Link>
            <div className="explorer-page-list" aria-label={`${chapter.title} pages`}>
              {chapter.pages.map((page) => (
                <ExplorerPageLink
                  key={page.id}
                  page={page}
                  active={page.id === activePageId}
                  href={`/studio/${projectId}?page=${page.id}`}
                />
              ))}
              {canCreate && <button type="button" className="explorer-add-page" onClick={() => void createPage(chapter.id)} disabled={pendingIds.has(chapter.id)}>
                <FilePlus2 size={15} />Add page
              </button>}
            </div>
          </section>
        ))}
      </div>
      {canCreate && <button type="button" className="explorer-add-chapter" onClick={() => void createChapter()} disabled={pendingIds.has("new-chapter")}><Plus size={16} />Add chapter</button>}
      {error && <p className="inline-error" role="alert">{error}</p>}
      <div className="sidebar-tip"><span>✦</span><p>Drafts are private. Publish a chapter when you’re ready to share it.</p></div>
    </aside>
  );
}
