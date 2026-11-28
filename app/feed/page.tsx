import Link from "next/link";
import Image from "next/image";
import { Heart, MessageCircle, ArrowUpRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { Notice } from "@/components/notice";
import { addProjectComment, toggleProjectLike } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function FeedPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, supabase] = await Promise.all([searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  const { data: projects, error: projectsError } = await supabase
    .from("projects")
    .select("id,title,slug,description,genre,owner_id,updated_at,chapters(id,chapter_number,title,status,published_at,pages(id,page_number,artwork_path))")
    .eq("status", "published")
    .order("updated_at", { ascending: false })
    .limit(40);
  if (projectsError) throw new Error("Unable to load the feed.");

  const publishedProjects = (projects ?? []).filter((project) =>
    project.chapters?.some((chapter: { status: string }) => chapter.status === "published")
  );
  const projectIds = publishedProjects.map((project) => project.id);
  const ownerIds = [...new Set(publishedProjects.map((project) => project.owner_id))];

  const [{ data: creators }, { data: likes }, { data: comments }] = await Promise.all([
    ownerIds.length
      ? supabase.from("creator_profiles").select("id,display_name").in("id", ownerIds)
      : Promise.resolve({ data: [] }),
    projectIds.length
      ? supabase.from("project_likes").select("project_id,user_id").in("project_id", projectIds)
      : Promise.resolve({ data: [] }),
    projectIds.length
      ? supabase.from("project_comments").select("id,project_id,user_id,body,created_at").in("project_id", projectIds).order("created_at", { ascending: false }).limit(120)
      : Promise.resolve({ data: [] }),
  ]);

  const creatorNames = new Map((creators ?? []).map((creator) => [creator.id, creator.display_name]));
  const commentUserIds = [...new Set((comments ?? []).map((comment) => comment.user_id))];
  const { data: commentCreators } = commentUserIds.length
    ? await supabase.from("creator_profiles").select("id,display_name").in("id", commentUserIds)
    : { data: [] };
  const commentNames = new Map((commentCreators ?? []).map((creator) => [creator.id, creator.display_name]));

  const feedItems = await Promise.all(publishedProjects.map(async (project) => {
    const publishedChapters = (project.chapters ?? [])
      .filter((chapter: { status: string }) => chapter.status === "published")
      .sort((a: { published_at: string | null }, b: { published_at: string | null }) =>
        (b.published_at ?? "").localeCompare(a.published_at ?? "")
      );
    const firstPage = publishedChapters.flatMap((chapter: { pages: Array<{ artwork_path: string | null }> }) => chapter.pages ?? [])
      .find((page: { artwork_path: string | null }) => Boolean(page.artwork_path));
    let coverUrl: string | null = null;
    if (firstPage?.artwork_path) {
      const { data } = await supabase.storage.from("artwork").createSignedUrl(firstPage.artwork_path, 3600);
      coverUrl = data?.signedUrl ?? null;
    }
    const projectLikes = (likes ?? []).filter((like) => like.project_id === project.id);
    const projectComments = (comments ?? []).filter((comment) => comment.project_id === project.id).slice(0, 3);
    const latestChapter = publishedChapters[0];
    return { project, coverUrl, projectLikes, projectComments, latestChapter };
  }));

  return (
    <>
      <SiteHeader />
      <main className="feed-page">
        <div className="feed-heading">
          <div><span className="eyebrow">Community</span><h1>Discover</h1><p>Published projects and latest chapters from creators.</p></div>
          {user && <Link className="button button-dark" href="/dashboard">Create work <ArrowUpRight size={15} /></Link>}
        </div>
        {error && <Notice error={error} />}
        {feedItems.length ? (
          <div className="feed-layout">
            <section className="feed-list" aria-label="Published work">
              {feedItems.map(({ project, coverUrl, projectLikes, projectComments, latestChapter }) => {
                const liked = Boolean(user && projectLikes.some((like) => like.user_id === user.id));
                const projectLink = latestChapter
                  ? `/read/${project.slug}/${latestChapter.chapter_number}`
                  : `/read/${project.slug}/1`;
                return (
                  <article className="feed-card" key={project.id}>
                    <Link className="feed-cover" href={projectLink} aria-label={`Open ${project.title}`}>
                      {coverUrl
                        ? <Image src={coverUrl} alt={`${project.title} cover`} width={420} height={560} unoptimized />
                        : <div className="feed-cover-empty"><span>{project.title.slice(0, 1).toUpperCase()}</span><small>No artwork yet</small></div>}
                    </Link>
                    <div className="feed-card-body">
                      <div className="feed-card-meta">
                        <span className="feed-author">{creatorNames.get(project.owner_id) || "Creator"}</span>
                        <span>{project.genre}</span>
                      </div>
                      <Link href={projectLink}><h2>{project.title}</h2></Link>
                      {project.description && <p className="feed-description">{project.description}</p>}
                      {latestChapter && <Link className="feed-chapter" href={projectLink}>{latestChapter.title} <ArrowUpRight size={13} /></Link>}
                      <div className="feed-actions">
                        <form action={toggleProjectLike}>
                          <input type="hidden" name="project_id" value={project.id} />
                          <button className={`feed-action ${liked ? "active" : ""}`} type="submit" aria-label={liked ? "Unlike project" : "Like project"}>
                            <Heart size={16} fill={liked ? "currentColor" : "none"} /> {projectLikes.length}
                          </button>
                        </form>
                        <span className="feed-action"><MessageCircle size={16} /> {projectComments.length}</span>
                      </div>
                      {projectComments.length > 0 && (
                        <div className="feed-comments">
                          {projectComments.map((comment) => (
                            <div className="feed-comment" key={comment.id}>
                              <strong>{commentNames.get(comment.user_id) || "Creator"}</strong>
                              <p>{comment.body}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      {user ? (
                        <form action={addProjectComment} className="feed-comment-form">
                          <input type="hidden" name="project_id" value={project.id} />
                          <input name="body" maxLength={1000} placeholder="Add a comment" aria-label={`Comment on ${project.title}`} required />
                          <button type="submit">Post</button>
                        </form>
                      ) : (
                        <Link className="feed-sign-in" href="/login">Sign in to comment</Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          </div>
        ) : (
          <div className="feed-empty"><span className="eyebrow">No published work</span><h2>The feed is ready for the first release.</h2>{user && <Link className="button button-dark" href="/dashboard">Open workspace</Link>}</div>
        )}
      </main>
    </>
  );
}
