import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, PanelLeftClose } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { PageEditor } from "@/components/page-editor";
import { PublishButton } from "@/components/publish-button";
import { AddChapterButton } from "@/components/add-chapter-button";
import { AddPageButton } from "@/components/add-page-button";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ projectId: string }>; searchParams: Promise<{ page?: string }> };

export default async function StudioPage({ params, searchParams }: Props) {
  const [{ projectId }, { page: selectedPageId }, supabase] = await Promise.all([params, searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: project } = await supabase.from("projects").select("id,title,description,owner_id,slug").eq("id", projectId).eq("owner_id", user.id).maybeSingle();
  if (!project) notFound();

  const { data: chapters, error } = await supabase.from("chapters")
    .select("id,chapter_number,title,status,published_at,pages(id,page_number,dialogue,artwork_path)")
    .eq("project_id", project.id)
    .order("chapter_number", { ascending: true });
  if (error) throw new Error("Unable to load project chapters.");
  const ordered = (chapters ?? []).map((chapter) => ({ ...chapter, pages: [...(chapter.pages ?? [])].sort((a, b) => a.page_number - b.page_number) }));
  const pageIds = ordered.flatMap((chapter) => chapter.pages.map((item) => item.id));
  const { data: notes, error: notesError } = pageIds.length
    ? await supabase.from("page_notes").select("page_id,script").in("page_id", pageIds)
    : { data: [], error: null };
  if (notesError) throw new Error("Unable to load private page notes.");
  const scriptByPage = new Map((notes ?? []).map((note) => [note.page_id, note.script]));
  const selected = selectedPageId
    ? ordered.flatMap((chapter) => chapter.pages.map((page) => ({ ...page, chapter }))).find((page) => page.id === selectedPageId)
    : undefined;
  const currentChapter = selected?.chapter ?? ordered[0];
  const page = selected ?? currentChapter?.pages[0];
  if (!currentChapter || !page) {
    return <><SiteHeader /><main className="empty-studio"><span className="eyebrow">Project setup</span><h1>No editable pages found.</h1><p>Add a page to continue editing this project.</p><Link className="button button-dark" href="/dashboard">Back to projects</Link></main></>;
  }
  let artworkUrl: string | null = null;
  if (page.artwork_path) {
    const { data, error: artworkError } = await supabase.storage.from("artwork").createSignedUrl(page.artwork_path, 3600);
    if (artworkError) throw new Error("Unable to load the page artwork.");
    artworkUrl = data?.signedUrl ?? null;
  }
  const currentPageIndex = currentChapter.pages.findIndex((entry) => entry.id === page.id);
  const previous = currentChapter.pages[currentPageIndex - 1];
  const next = currentChapter.pages[currentPageIndex + 1];

  return (
    <>
      <SiteHeader />
      <main className="studio-page">
        <div className="studio-topbar">
          <div className="studio-breadcrumb"><Link href="/dashboard" aria-label="Back to projects"><ChevronLeft size={17} /></Link><span className="breadcrumb-divider">/</span><span className="breadcrumb-project">{project.title}</span><span className="breadcrumb-divider">/</span><span>{currentChapter.title}</span></div>
          <div className="studio-top-actions"><span className="autosave-indicator"><i /> Your work is private</span><Link href="/dashboard" className="button button-quiet button-small"><PanelLeftClose size={14} /> Exit editor</Link></div>
        </div>
        <div className="studio-workspace">
          <aside className="chapter-sidebar">
            <div className="chapter-sidebar-heading"><span className="eyebrow">Your story</span><h2>{project.title}</h2><p>{project.description || "A story in the making."}</p></div>
            <div className="chapter-list-head"><span>CHAPTERS</span><span>{ordered.length.toString().padStart(2, "0")}</span></div>
            <div className="chapter-list">
              {ordered.map((chapter) => (
                <div key={chapter.id} className={`chapter-item ${currentChapter.id === chapter.id ? "chapter-active" : ""}`}>
                  <Link href={`/studio/${project.id}?page=${chapter.pages[0]?.id}`}><span className="chapter-number">{String(chapter.chapter_number).padStart(2, "0")}</span><span className="chapter-title">{chapter.title}<small>{chapter.pages.length} page{chapter.pages.length === 1 ? "" : "s"}</small></span><i className={`chapter-state ${chapter.status === "published" ? "chapter-state-live" : ""}`} /></Link>
                </div>
              ))}
            </div>
            <AddChapterButton projectId={project.id} />
            <div className="sidebar-tip"><span>✦</span><p>Drafts are private. Publish a chapter when you’re ready to share it.</p></div>
          </aside>
          <section className="studio-main">
            <div className="editor-heading"><div><span className="eyebrow">{project.title} <span className="heading-slash">/</span> CHAPTER {String(currentChapter.chapter_number).padStart(2, "0")}</span><h1>{currentChapter.title}<span className="title-edit-dot">.</span></h1></div><div className="editor-page-actions"><AddPageButton chapterId={currentChapter.id} projectId={project.id} /><div className="editor-page-nav"><Link aria-disabled={!previous} className={`page-nav-button ${!previous ? "disabled" : ""}`} href={previous ? `/studio/${project.id}?page=${previous.id}` : "#"}><ChevronLeft size={16} /><span>Prev</span></Link><span className="page-number">{String(currentPageIndex + 1).padStart(2, "0")} <i>/</i> {String(currentChapter.pages.length).padStart(2, "0")}</span><Link aria-disabled={!next} className={`page-nav-button ${!next ? "disabled" : ""}`} href={next ? `/studio/${project.id}?page=${next.id}` : "#"}><span>Next</span><ChevronRight size={16} /></Link></div></div></div>
            <PageEditor key={page.id} pageId={page.id} projectId={project.id} userId={user.id} initialScript={scriptByPage.get(page.id) ?? ""} initialDialogue={page.dialogue} imageUrl={artworkUrl} />
            <div className="studio-footer-bar"><div><i className="status-dot status-dot-green" /> Page saved to your private workspace</div><div className="publish-actions"><Link className="button button-quiet button-small" href={`/read/${project.slug}/${currentChapter.chapter_number}${currentChapter.status === "published" ? "" : "?preview=1"}`} target="_blank">Preview chapter ↗</Link><PublishButton chapterId={currentChapter.id} published={currentChapter.status === "published"} /></div></div>
          </section>
        </div>
      </main>
    </>
  );
}
