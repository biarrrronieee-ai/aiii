import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Eye, PanelLeftClose, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { PageEditor } from "@/components/page-editor";
import { PublishButton } from "@/components/publish-button";
import { AddChapterButton } from "@/components/add-chapter-button";
import { AddPageButton } from "@/components/add-page-button";
import { ProjectCollaborators } from "@/components/project-collaborators";
import { ProjectCallRoom } from "@/components/project-call-room";
import { ScheduleReleases } from "@/components/schedule-releases";
import { ProcessAssetManager } from "@/components/process-asset-manager";
import { StudioSaveStatusProvider, StudioUnsavedIndicator } from "@/components/studio-save-status";
import { StudioErrorBoundary } from "@/components/studio/studio-error-boundary";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ projectId: string }>; searchParams: Promise<{ page?: string }> };

export default async function StudioPage({ params, searchParams }: Props) {
  const [{ projectId }, { page: selectedPageId }, supabase] = await Promise.all([params, searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: project, error: projectError } = await supabase.from("projects")
    .select("id,title,description,owner_id,slug")
    .eq("id", projectId)
    .maybeSingle();
  if (projectError || !project) notFound();
  const isOwner = project.owner_id === user.id;
  const { data: collaborator, error: collaboratorError } = isOwner
    ? { data: null, error: null }
    : await supabase.from("project_collaborators").select("role").eq("project_id", project.id).eq("user_id", user.id).maybeSingle();
  if (collaboratorError || (!isOwner && !collaborator)) notFound();
  const access = isOwner ? "owner" : collaborator?.role;
  const canEditScript = access === "owner" || access === "script_only";
  const canEditCanvas = access === "owner" || access === "canvas_edit";
  const metadataDisplayName = user.user_metadata.display_name;
  const displayName = typeof metadataDisplayName === "string" && metadataDisplayName.trim()
    ? metadataDisplayName.trim()
    : "Creator";

  const { data: chapters, error } = await supabase.from("chapters")
    .select("id,chapter_number,title,status,published_at,scheduled_at,pages(id,page_number,artwork_path)")
    .eq("project_id", project.id)
    .order("chapter_number", { ascending: true });
  if (error) throw new Error("Unable to load project chapters.");
  const ordered = (chapters ?? []).map((chapter) => ({ ...chapter, pages: [...(chapter.pages ?? [])].sort((a, b) => a.page_number - b.page_number) }));
  const pageIds = ordered.flatMap((chapter) => chapter.pages.map((item) => item.id));
  const { data: notes, error: notesError } = pageIds.length
    ? await supabase.from("page_notes").select("page_id,script").in("page_id", pageIds)
    : { data: [], error: null };
  if (notesError) throw new Error("Unable to load private page notes.");
  const scriptByPage = new Map<string, string | null>((notes ?? []).map((note: { page_id: string; script: string | null }) => [note.page_id, note.script] as const));
  const { data: collaboratorRows, error: collaboratorRowsError } = isOwner
    ? await supabase.from("project_collaborators").select("user_id,role").eq("project_id", project.id)
    : { data: [], error: null };
  if (collaboratorRowsError) throw new Error("Unable to load project collaborators.");
  const collaboratorIds = (collaboratorRows ?? []).map((entry) => entry.user_id);
  const { data: collaboratorProfiles, error: collaboratorProfilesError } = collaboratorIds.length
    ? await supabase.from("creator_profiles").select("id,display_name").in("id", collaboratorIds)
    : { data: [], error: null };
  if (collaboratorProfilesError) throw new Error("Unable to load collaborator profiles.");
  const collaboratorNames = new Map((collaboratorProfiles ?? []).map((profile) => [profile.id, profile.display_name]));
  const collaborators = (collaboratorRows ?? []).map((entry) => ({
    user_id: entry.user_id,
    role: entry.role === "canvas_edit" ? "canvas_edit" as const : "script_only" as const,
    display_name: collaboratorNames.get(entry.user_id) || "Creator",
  }));
  const selected = selectedPageId
    ? ordered.flatMap((chapter) => chapter.pages.map((page) => ({ ...page, chapter }))).find((page) => page.id === selectedPageId)
    : undefined;
  const currentChapter = selected?.chapter ?? ordered[0];
  const page = selected ?? currentChapter?.pages[0];
  if (!currentChapter || !page) {
    return <><SiteHeader /><main className="empty-studio"><span className="eyebrow">Project setup</span><h1>No editable pages found.</h1><p>Add a page to continue editing this project.</p><Link className="button button-dark" href="/dashboard"><ArrowLeft size={14} aria-hidden="true" />Back to projects</Link></main></>;
  }
  const { data: dialogueRows, error: dialogueError } = await supabase.rpc("get_chapter_dialogue", {
    target_chapter_id: currentChapter.id,
  });
  if (dialogueError) throw new Error("Unable to load chapter dialogue.");
  const dialogueByPage = new Map<string, string | null>((dialogueRows ?? []).map((row: { page_id: string; dialogue: string | null }) => [row.page_id, row.dialogue] as const));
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
      <StudioSaveStatusProvider>
      <main className="studio-page">
        <div className="studio-topbar">
          <div className="studio-breadcrumb"><Link href="/dashboard" aria-label="Back to projects"><ChevronLeft size={17} /></Link><span className="breadcrumb-divider">/</span><span className="breadcrumb-project">{project.title}</span><span className="breadcrumb-divider">/</span><span>{currentChapter.title}</span></div>
          <div className="studio-top-actions"><StudioUnsavedIndicator savedLabel={isOwner ? "Your work is private" : access === "script_only" ? "Script collaborator" : "Canvas collaborator"} /><Link href="/dashboard" className="button button-quiet button-small"><PanelLeftClose size={14} /> Exit editor</Link></div>
        </div>
        <div className="studio-workspace">
          <aside className="chapter-sidebar" id="chapter-navigation">
            <div className="chapter-sidebar-heading"><span className="eyebrow">Your story</span><h2>{project.title}</h2><p>{project.description || "A story in the making."}</p></div>
            <div className="chapter-list-head"><span>CHAPTERS</span><span>{ordered.length.toString().padStart(2, "0")}</span></div>
            <div className="chapter-list">
              {ordered.map((chapter) => (
                <div key={chapter.id} className={`chapter-item ${currentChapter.id === chapter.id ? "chapter-active" : ""}`}>
                  <Link href={`/studio/${project.id}?page=${chapter.pages[0]?.id}`}><span className="chapter-number">{String(chapter.chapter_number).padStart(2, "0")}</span><span className="chapter-title">{chapter.title}<small>{chapter.pages.length} page{chapter.pages.length === 1 ? "" : "s"}</small></span><i className={`chapter-state ${chapter.status === "published" ? "chapter-state-live" : ""}`} /></Link>
                </div>
              ))}
            </div>
            {isOwner && <AddChapterButton projectId={project.id} />}
            <div className="sidebar-tip"><span>✦</span><p>Drafts are private. Publish a chapter when you’re ready to share it.</p></div>
          </aside>
          <section className="studio-main">
            <div className="editor-heading"><div><span className="eyebrow">{project.title} <span className="heading-slash">/</span> CHAPTER {String(currentChapter.chapter_number).padStart(2, "0")}</span><h1>{currentChapter.title}<span className="title-edit-dot">.</span></h1></div><div className="editor-page-actions">{isOwner && <AddPageButton chapterId={currentChapter.id} projectId={project.id} />}<div className="editor-page-nav"><Link aria-disabled={!previous} className={`page-nav-button ${!previous ? "disabled" : ""}`} href={previous ? `/studio/${project.id}?page=${previous.id}` : "#"}><ChevronLeft size={16} /><span>Prev</span></Link><span className="page-number">{String(currentPageIndex + 1).padStart(2, "0")} <i>/</i> {String(currentChapter.pages.length).padStart(2, "0")}</span><Link aria-disabled={!next} className={`page-nav-button ${!next ? "disabled" : ""}`} href={next ? `/studio/${project.id}?page=${next.id}` : "#"}><span>Next</span><ChevronRight size={16} /></Link></div></div></div>
            <nav className="studio-feature-nav" aria-label="Workspace features">
              <a href="#chapter-navigation">Chapters</a>
              <a href="#page-editor" className="is-active" aria-current="location">Page editor</a>
              <a href="#call-room">Voice &amp; video</a>
              {isOwner && <>
                <a href="#process-assets">Process artwork</a>
                <a href="#collaborators">Collaborators</a>
                <a href="#release-schedule">Release schedule</a>
              </>}
              <a href="#publish-controls">Preview &amp; publish</a>
            </nav>
            <div className="studio-feature-anchor" id="page-editor">
              <StudioErrorBoundary label="page editor"><PageEditor key={page.id} pageId={page.id} projectId={project.id} userId={user.id} initialScript={scriptByPage.get(page.id) ?? ""} initialDialogue={dialogueByPage.get(page.id) ?? ""} imageUrl={artworkUrl} canEditScript={canEditScript} canEditCanvas={canEditCanvas} /></StudioErrorBoundary>
            </div>
            <div className="studio-feature-anchor" id="call-room">
              <ProjectCallRoom projectId={project.id} userId={user.id} displayName={displayName} />
            </div>
            {isOwner && <div className="studio-feature-anchor" id="process-assets"><ProcessAssetManager projectId={project.id} chapterId={currentChapter.id} ownerId={user.id} /></div>}
            {isOwner && <div className="studio-owner-tools">
              <div className="studio-feature-anchor" id="collaborators"><ProjectCollaborators projectId={project.id} collaborators={collaborators} /></div>
              <div className="studio-feature-anchor" id="release-schedule"><ScheduleReleases projectId={project.id} chapters={ordered.map(({ id, chapter_number, title, status, scheduled_at }) => ({ id, chapter_number, title, status, scheduled_at }))} /></div>
            </div>}
            <div className="studio-footer-bar studio-feature-anchor" id="publish-controls"><div><i className="status-dot status-dot-green" />{isOwner ? "Page saved to your private workspace" : "Changes are saved to the shared project"}</div><div className="publish-actions"><Link className="button button-quiet button-small" href={`/read/${project.slug}/${currentChapter.chapter_number}${currentChapter.status === "published" ? "" : "?preview=1"}`} target="_blank"><Eye size={13} aria-hidden="true" />Preview chapter</Link><Link className="button button-quiet button-small" href={`/read/${project.slug}/${currentChapter.chapter_number}?preview=1&layout=mobile`} target="_blank"><Smartphone size={13} aria-hidden="true" />Vertical preview</Link>{isOwner && <PublishButton chapterId={currentChapter.id} published={currentChapter.status === "published"} />}</div></div>
          </section>
        </div>
      </main>
      </StudioSaveStatusProvider>
    </>
  );
}
