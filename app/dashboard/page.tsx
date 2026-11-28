import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, BookOpen, Clock3, Layers3, Settings2 } from "lucide-react";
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
  const [{ data: profile }, { data: projects, error }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    supabase.from("projects").select("id,title,genre,status,updated_at,slug,chapters(status)").eq("owner_id", user.id).order("updated_at", { ascending: false }),
  ]);
  if (error) throw new Error("Unable to load your projects.");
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
          <Link className="sidebar-link" href="/settings"><Settings2 size={17} /> Account settings</Link>
          {user.app_metadata.role === "admin" && <><span className="sidebar-label sidebar-label-spaced">MANAGEMENT</span><Link className="sidebar-link" href="/admin"><Settings2 size={17} /> Admin dashboard</Link></>}
          <div className="sidebar-note"><span>✳</span><b>Make room for wonder.</b><p>Your next idea could become someone&apos;s new favorite story.</p></div>
          <div className="sidebar-foot">MANGAMANHWA STUDIO <span>v1.0</span></div>
        </aside>
        <section className="dashboard-main">
          <div className="dashboard-top"><div><span className="eyebrow">Your creative space</span><h1>Good to see you, {name.split(" ")[0]}<span className="greeting-dot">.</span></h1><p>Every story starts with a single page. What will yours be?</p></div><NewProjectForm /></div>
          {queryError && <Notice error={queryError} />}
          <div className="stats-row">
            <article className="stat-card"><span className="stat-icon coral"><Layers3 size={18} /></span><div><span className="stat-label">Total projects</span><strong>{projects?.length ?? 0}</strong></div><small>Your worlds</small></article>
            <article className="stat-card"><span className="stat-icon peach"><BookOpen size={18} /></span><div><span className="stat-label">Chapters</span><strong>{chapters}</strong></div><small>Pages in progress</small></article>
            <article className="stat-card"><span className="stat-icon sage"><ArrowUpRight size={18} /></span><div><span className="stat-label">Published</span><strong>{published}</strong></div><small>Out in the world</small></article>
          </div>
          <div className="section-heading"><div><h2>Your projects</h2><p>A little progress adds up to a lot of story.</p></div><span className="project-count">{projects?.length ?? 0} PROJECT{projects?.length === 1 ? "" : "S"}</span></div>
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
            <div className="empty-projects"><div className="empty-illustration"><div>✳</div><span>01</span></div><span className="eyebrow">The first page is yours</span><h3>Your next favorite story<br />hasn&apos;t been written yet.</h3><p>Start with a spark — a character, a scene, a feeling. We&apos;ll help you build from there.</p><NewProjectForm /></div>
          )}
          <div className="dashboard-footnote"><Clock3 size={14} /> Your work is private until you choose to publish it.</div>
        </section>
      </main>
    </>
  );
}
