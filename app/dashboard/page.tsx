import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, BookOpen, Clock3, Compass, Layers3, Settings2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { initials, formatDate } from "@/lib/utils";
import { SiteHeader } from "@/components/site-header";
import { NewProjectForm } from "@/components/new-project-form";
import { Notice } from "@/components/notice";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error: queryError }, supabase] = await Promise.all([searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: projects, error }, { data: progress, error: progressError }, { data: bookmarks, error: bookmarksError }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    supabase.from("projects").select("id,title,genre,status,updated_at,slug,chapters(status)").eq("owner_id", user.id).order("updated_at", { ascending: false }),
    supabase.from("reading_progress").select("project_id,chapter_id,page_number,updated_at").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(6),
    supabase.from("project_bookmarks").select("project_id").eq("user_id", user.id).order("created_at", { ascending: false }).limit(6),
  ]);
  if (error || progressError || bookmarksError) throw new Error("Unable to load your workspace.");
  const relatedProjectIds = [...new Set([...(progress ?? []).map((item) => item.project_id), ...(bookmarks ?? []).map((item) => item.project_id)])];
  const relatedChapterIds = [...new Set((progress ?? []).map((item) => item.chapter_id))];
  const [{ data: readingProjects, error: readingProjectsError }, { data: readingChapters, error: readingChaptersError }] = await Promise.all([
    relatedProjectIds.length
      ? supabase.from("projects").select("id,title,slug,chapters(chapter_number,title,status,published_at)").in("id", relatedProjectIds).eq("status", "published")
      : Promise.resolve({ data: [], error: null }),
    relatedChapterIds.length
      ? supabase.from("chapters").select("id,chapter_number,title").in("id", relatedChapterIds).eq("status", "published")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (readingProjectsError || readingChaptersError) throw new Error("Unable to load your reading list.");
  const readingProjectById = new Map((readingProjects ?? []).map((project) => [project.id, project]));
  const readingChapterById = new Map((readingChapters ?? []).map((chapter) => [chapter.id, chapter]));
  const name = profile?.display_name || user.user_metadata.display_name || user.email?.split("@")[0] || "Creator";
  const chapters = projects?.reduce((total, project) => total + (project.chapters?.length ?? 0), 0) ?? 0;
  const published = projects?.filter((project) => project.status === "published").length ?? 0;

  return (
    <>
      <SiteHeader />
      <main className="app-shell">
        <aside className="app-sidebar">
          <div className="sidebar-profile"><span className="profile-avatar">{initials(name)}</span><div><strong>{name}</strong><small>Creator account</small></div></div>
          <span className="sidebar-label">WORKSPACE</span>
          <Link className="sidebar-link active" href="/dashboard"><Layers3 size={17} /> My projects <span className="sidebar-count">{projects?.length ?? 0}</span></Link>
          <Link className="sidebar-link" href="/feed"><Compass size={17} /> Discover</Link>
          <Link className="sidebar-link" href="/settings"><Settings2 size={17} /> Account settings</Link>
          {user.app_metadata.role === "admin" && <><span className="sidebar-label sidebar-label-spaced">MANAGEMENT</span><Link className="sidebar-link" href="/admin"><Settings2 size={17} /> Admin dashboard</Link></>}
          <div className="sidebar-note"><span>✳</span><b>Creator workspace</b><p>Keep scripts, pages, and artwork organized in one project.</p></div>
          <div className="sidebar-foot">MANGAMANHWA STUDIO <span>v1.0</span></div>
        </aside>
        <section className="dashboard-main">
          <div className="dashboard-top"><div><span className="eyebrow">Projects</span><h1>Welcome, {name.split(" ")[0]}<span className="greeting-dot">.</span></h1><p>Create and manage your manga and manhwa projects.</p></div><NewProjectForm /></div>
          {queryError && <Notice error={queryError} />}
          <div className="stats-row">
            <article className="stat-card"><span className="stat-icon coral"><Layers3 size={18} /></span><div><span className="stat-label">Total projects</span><strong>{projects?.length ?? 0}</strong></div><small>Your worlds</small></article>
            <article className="stat-card"><span className="stat-icon peach"><BookOpen size={18} /></span><div><span className="stat-label">Chapters</span><strong>{chapters}</strong></div><small>Pages in progress</small></article>
            <article className="stat-card"><span className="stat-icon sage"><ArrowUpRight size={18} /></span><div><span className="stat-label">Published</span><strong>{published}</strong></div><small>Out in the world</small></article>
          </div>
          {(progress?.length || bookmarks?.length) ? (
            <section className="reader-library">
              <div className="section-heading"><div><h2>Your reading library</h2><p>Pick up where you left off or revisit a saved series.</p></div></div>
              {progress?.length ? <div className="library-list">
                {progress.map((item) => {
                  const project = readingProjectById.get(item.project_id);
                  const chapter = readingChapterById.get(item.chapter_id);
                  if (!project || !chapter) return null;
                  return <Link key={item.project_id} className="library-item" href={`/read/${project.slug}/${chapter.chapter_number}#page-${item.page_number}`}>
                    <span><strong>{project.title}</strong><small>Continue: {chapter.title}, page {item.page_number}</small></span><span className="library-item-action">Continue reading <span aria-hidden="true">→</span></span>
                  </Link>;
                })}
              </div> : null}
              {bookmarks?.length ? <div className="library-bookmarks">
                {bookmarks.map((item) => {
                  const project = readingProjectById.get(item.project_id);
                  if (!project) return null;
                  const latest = (project.chapters ?? []).filter((chapter: { status: string }) => chapter.status === "published")
                    .sort((a: { chapter_number: number }, b: { chapter_number: number }) => b.chapter_number - a.chapter_number)[0];
                  if (!latest) return null;
                  return <Link key={item.project_id} href={`/read/${project.slug}/${latest.chapter_number}`} className="library-bookmark">{project.title}<span>Saved series · {latest.title ?? `Chapter ${latest.chapter_number}`}</span></Link>;
                })}
              </div> : null}
            </section>
          ) : null}
          <div className="section-heading"><div><h2>Your projects</h2><p>Manage scripts, chapters, artwork, and publishing status.</p></div><span className="project-count">{projects?.length ?? 0} PROJECT{projects?.length === 1 ? "" : "S"}</span></div>
          {projects?.length ? (
            <div className="project-grid">
              {projects.map((project, index) => (
                <Link key={project.id} href={`/studio/${project.id}`} className="project-card">
                  <div className={`project-cover cover-tone-${index % 4}`}><div className="cover-decoration"><span>{["月", "星", "夢", "花"][index % 4]}</span></div><span className="project-genre">{project.genre || "Original"}</span><span className="project-cover-label">A STORY BY YOU</span></div>
                  <div className="project-card-body"><div><h3>{project.title}</h3><p><BookOpen size={13} /> {project.chapters?.length ?? 0} chapter{project.chapters?.length === 1 ? "" : "s"} <span>·</span> Edited {formatDate(project.updated_at)}</p></div><span className={`status-pill ${project.status === "published" ? "status-live" : ""}`}>{project.status === "published" ? "Published" : "In progress"}</span></div>
                </Link>
              ))}
              <NewProjectForm variant="card" />
            </div>
          ) : (
            <div className="empty-projects"><div className="empty-illustration"><div>✳</div><span>01</span></div><span className="eyebrow">Your first steps</span><h3>Create your first project</h3><p>Start with a title and genre, then build your story one chapter at a time.</p><ol className="creator-onboarding-list"><li><b>Start a project</b><span>Choose a title, description, and genre.</span></li><li><b>Build a chapter</b><span>Add pages, dialogue, and artwork in Studio.</span></li><li><b>Preview, then publish</b><span>Check your chapter as a reader before sharing it.</span></li></ol><NewProjectForm /></div>
          )}
          <div className="dashboard-footnote"><Clock3 size={14} /> Your work is private until you choose to publish it.</div>
        </section>
      </main>
    </>
  );
}
