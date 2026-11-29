import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, BookOpen } from "lucide-react";
import { CreatorSafetyControls } from "@/components/creator-safety-controls";
import { SiteHeader } from "@/components/site-header";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function CreatorPage({ params }: { params: Promise<{ creatorId: string }> }) {
  const { creatorId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(creatorId)) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [{ data: creator, error: creatorError }, { data: projects, error: projectsError }, { data: block, error: blockError }] = await Promise.all([
    supabase.from("creator_profiles").select("id,display_name,bio,avatar_url").eq("id", creatorId).maybeSingle(),
    supabase.from("projects").select("id,title,slug,description,genre,updated_at,chapters(chapter_number,title,status,published_at)")
      .eq("owner_id", creatorId).eq("status", "published").order("updated_at", { ascending: false }),
    user && user.id !== creatorId
      ? supabase.from("user_blocks").select("blocked_id").eq("blocker_id", user.id).eq("blocked_id", creatorId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (creatorError || projectsError || blockError) throw new Error("Unable to load this creator profile.");
  if (!creator || (!projects?.length && user?.id !== creatorId)) notFound();
  const isBlocked = Boolean(block);
  const publicProjects = isBlocked ? [] : projects ?? [];

  return (
    <>
      <SiteHeader />
      <main className="creator-profile-page">
        <Link href="/creators" className="creator-back-link">← All creators</Link>
        <section className="creator-profile-card">
          {creator.avatar_url
            ? <Image className="creator-profile-avatar" src={creator.avatar_url} alt="" width={104} height={104} unoptimized />
            : <span className="creator-profile-avatar creator-avatar-fallback">{creator.display_name.slice(0, 1).toUpperCase()}</span>}
          <div className="creator-profile-info">
            <span className="eyebrow">Creator</span>
            <h1>{creator.display_name}</h1>
            <p>{creator.bio || "An independent storyteller sharing original work."}</p>
            <span className="creator-project-count">{isBlocked ? "Creator hidden from your view" : `${projects?.length ?? 0} published project${projects?.length === 1 ? "" : "s"}`}</span>
          </div>
          {user && user.id !== creatorId && <CreatorSafetyControls creatorId={creatorId} targetType="creator" targetId={creatorId} initiallyBlocked={isBlocked} />}
          {creatorId === user?.id && <Link className="button button-quiet button-small" href="/settings">Edit profile <ArrowUpRight size={14} /></Link>}
        </section>
        <section className="creator-work-section">
          <div className="section-heading"><div><h2>Published work</h2><p>Stories by {creator.display_name}.</p></div></div>
          {isBlocked ? (
            <div className="directory-empty"><h3>This creator is blocked</h3><p>Unblock them above to see their public stories.</p></div>
          ) : publicProjects.length ? (
            <div className="creator-work-grid">
              {publicProjects.map((project) => {
                const chapters = (project.chapters ?? []).filter((chapter: { status: string }) => chapter.status === "published")
                  .sort((a: { chapter_number: number }, b: { chapter_number: number }) => b.chapter_number - a.chapter_number);
                const latest = chapters[0];
                return (
                  <article className="creator-work-card" key={project.id}>
                    <span className="eyebrow">{project.genre}</span>
                    <h3>{project.title}</h3>
                    <p>{project.description || "A story by an independent creator."}</p>
                    <div className="creator-work-meta"><span><BookOpen size={14} /> {chapters.length} chapters</span>
                      {latest && <Link href={`/read/${project.slug}/${latest.chapter_number}`}>Read latest <ArrowUpRight size={14} /></Link>}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="directory-empty"><h3>No published work yet</h3><p>This creator’s stories will appear here once they publish.</p></div>
          )}
        </section>
      </main>
    </>
  );
}
