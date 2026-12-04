import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, Filter, MessageCircle, Plus, Send, UserPlus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { Notice } from "@/components/notice";
import { addProjectComment, requestCreatorConnection } from "@/app/actions";
import { CreatorSafetyControls } from "@/components/creator-safety-controls";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { FeedSearchInput } from "@/components/feed-search-input";
import { OptimisticLikeButton } from "@/components/optimistic-like-button";

export const dynamic = "force-dynamic";

const genres = ["Fantasy", "Romance", "Action", "Drama", "Sci-fi", "Slice of life", "Mystery", "Other"];

export default async function FeedPage({ searchParams }: { searchParams: Promise<{ error?: string; q?: string; genre?: string; sort?: string }> }) {
  const [{ error, q: rawQuery, genre: rawGenre, sort: rawSort }, supabase] = await Promise.all([searchParams, createClient()]);
  const { data: { user } } = await supabase.auth.getUser();
  const query = (rawQuery ?? "").normalize("NFKC").replace(new RegExp("[^\\p{L}\\p{N}\\s-]", "gu"), "").trim().slice(0, 80);
  const genre = genres.includes(rawGenre ?? "") ? rawGenre : "";
  const sort = rawSort === "popular" ? "popular" : "recent";
  let projectRequest = supabase.from("projects")
    .select("id,title,slug,description,genre,owner_id,updated_at,chapters(id,chapter_number,title,status,published_at,pages(id,page_number,artwork_path))")
    .eq("status", "published");
  if (genre) projectRequest = projectRequest.eq("genre", genre);
  if (query) projectRequest = projectRequest.or(`title.ilike.%${query}%,description.ilike.%${query}%`);
  const { data: projects, error: projectsError } = await projectRequest.order("updated_at", { ascending: false }).limit(80);
  if (projectsError) throw new Error("Unable to load the feed.");

  const publishedProjects = (projects ?? []).filter((project) =>
    project.chapters?.some((chapter: { status: string }) => chapter.status === "published")
  );
  const projectIds = publishedProjects.map((project) => project.id);
  const ownerIds = [...new Set(publishedProjects.map((project) => project.owner_id))];

  const [
    { data: creators, error: creatorsError },
    { data: likes, error: likesError },
    { data: comments, error: commentsError },
    { data: connections, error: connectionsError },
    { data: blocks, error: blocksError },
  ] = await Promise.all([
    ownerIds.length
      ? supabase.from("creator_profiles").select("id,display_name").in("id", ownerIds)
      : Promise.resolve({ data: [], error: null }),
    projectIds.length
      ? supabase.from("project_likes").select("project_id,user_id").in("project_id", projectIds)
      : Promise.resolve({ data: [], error: null }),
    projectIds.length
      ? supabase.from("project_comments").select("id,project_id,user_id,body,created_at").in("project_id", projectIds).order("created_at", { ascending: false }).limit(120)
      : Promise.resolve({ data: [], error: null }),
    user
      ? supabase.from("creator_connections").select("user_low,user_high,requested_by,status")
        .or(`user_low.eq.${user.id},user_high.eq.${user.id}`)
      : Promise.resolve({ data: [], error: null }),
    user
      ? supabase.from("user_blocks").select("blocked_id").eq("blocker_id", user.id)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (creatorsError || likesError || commentsError || connectionsError || blocksError) throw new Error("Unable to load feed interactions.");

  const creatorNames = new Map((creators ?? []).map((creator) => [creator.id, creator.display_name]));
  const commentUserIds = [...new Set((comments ?? []).map((comment) => comment.user_id))];
  const creatorConnections = new Map((connections ?? []).map((connection) => [`${connection.user_low}:${connection.user_high}`, connection]));
  const { data: commentCreators, error: commentCreatorsError } = commentUserIds.length
    ? await supabase.from("creator_profiles").select("id,display_name").in("id", commentUserIds)
    : { data: [], error: null };
  if (commentCreatorsError) throw new Error("Unable to load comment authors.");
  const commentNames = new Map((commentCreators ?? []).map((creator) => [creator.id, creator.display_name]));
  const blockedIds = new Set((blocks ?? []).map((block) => block.blocked_id));

  const visibleProjects = publishedProjects.filter((project) => !blockedIds.has(project.owner_id));
  const feedItems = await Promise.all(visibleProjects.map(async (project) => {
    const publishedChapters = (project.chapters ?? [])
      .filter((chapter: { status: string }) => chapter.status === "published")
      .sort((a: { published_at: string | null }, b: { published_at: string | null }) =>
        (b.published_at ?? "").localeCompare(a.published_at ?? "")
      );
    const firstPage = publishedChapters.flatMap((chapter: { pages: Array<{ artwork_path: string | null }> }) => chapter.pages ?? [])
      .find((page: { artwork_path: string | null }) => Boolean(page.artwork_path));
    let coverUrl: string | null = null;
    if (firstPage?.artwork_path) {
      const { data, error: artworkError } = await supabase.storage.from("artwork").createSignedUrl(firstPage.artwork_path, 3600);
      if (artworkError) throw new Error("Unable to load artwork for the feed.");
      coverUrl = data?.signedUrl ?? null;
    }
    const projectLikes = (likes ?? []).filter((like) => like.project_id === project.id);
    const projectComments = (comments ?? []).filter((comment) => comment.project_id === project.id && !blockedIds.has(comment.user_id)).slice(0, 3);
    const latestChapter = publishedChapters[0];
    return { project, coverUrl, projectLikes, projectComments, latestChapter };
  }));
  if (sort === "popular") {
    feedItems.sort((a, b) => b.projectLikes.length - a.projectLikes.length || b.project.updated_at.localeCompare(a.project.updated_at));
  }

  return (
    <>
      <SiteHeader currentMode="feed" />
      <main className="feed-page">
        <div className="feed-heading">
          <div><span className="eyebrow">Community</span><h1>Discover</h1><p>Published projects and latest chapters from creators.</p></div>
          {user && <Link className="button button-accent" href="/dashboard">Create work <ArrowUpRight size={15} /></Link>}
        </div>
        <section className="feed-stories" aria-label="Featured creators">
          <Link className="feed-story feed-story-create" href={user ? "/dashboard" : "/try-studio"}>
            <span className="feed-story-avatar"><Plus size={20} /></span>
            <span>Your chapter</span>
          </Link>
          {[...new Map(feedItems.map((item) => [item.project.owner_id, {
            id: item.project.owner_id,
            slug: item.project.slug,
            name: creatorNames.get(item.project.owner_id) || "Creator",
            chapter: item.latestChapter,
          }] as const))).values()].slice(0, 8).map((creator) => (
            <Link className="feed-story" href={creator.chapter ? `/read/${creator.slug}/${creator.chapter.chapter_number}` : `/creators/${creator.id}`} key={creator.id}>
              <span className="feed-story-avatar">{creator.name.slice(0, 1).toUpperCase()}</span>
              <span>{creator.name}</span>
            </Link>
          ))}
        </section>
        <Link className="feed-composer" href={user ? "/dashboard" : "/login"}>
          <span className="feed-composer-avatar">{user ? (typeof user.user_metadata.display_name === "string" ? user.user_metadata.display_name.slice(0, 1).toUpperCase() : "Y") : "✦"}</span>
          <span>Share a WIP panel or publish an update…</span>
          <span className="feed-composer-action"><Plus size={17} />Create post</span>
        </Link>
        <form className="feed-filters" action="/feed" role="search">
          <label><span>Search stories</span><FeedSearchInput defaultValue={query} /></label>
          <label><span>Genre</span><select name="genre" defaultValue={genre}><option value="">All genres</option>{genres.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label><span>Sort by</span><select name="sort" defaultValue={sort}><option value="recent">Recently updated</option><option value="popular">Most liked</option></select></label>
          <button type="submit" className="button button-accent"><Filter size={14} aria-hidden="true" />Apply filters</button>
        </form>
        {error && <Notice error={error} />}
        {feedItems.length ? (
          <div className="feed-layout">
            <section className="feed-list" aria-label="Published work">
              {feedItems.map(({ project, coverUrl, projectLikes, projectComments, latestChapter }) => {
                const liked = Boolean(user && projectLikes.some((like) => like.user_id === user.id));
                const [connectionLow, connectionHigh] = user ? [user.id, project.owner_id].sort() : ["", ""];
                const connection = creatorConnections.get(`${connectionLow}:${connectionHigh}`);
                const projectLink = latestChapter
                  ? `/read/${project.slug}/${latestChapter.chapter_number}`
                  : `/read/${project.slug}/1`;
                return (
                  <article className="feed-card" key={project.id}>
                    <header className="feed-card-header">
                      <Link className="feed-author-avatar" href={`/creators/${project.owner_id}`} aria-label={`${creatorNames.get(project.owner_id) || "Creator"} profile`}>
                        {(creatorNames.get(project.owner_id) || "C").slice(0, 1).toUpperCase()}
                      </Link>
                      <div className="feed-card-author"><Link className="feed-author" href={`/creators/${project.owner_id}`}>{creatorNames.get(project.owner_id) || "Creator"}</Link><span>Creator · {project.genre} · Recently updated</span></div>
                      <details className="feed-more-menu">
                        <summary aria-label={`More options for ${project.title}`}>•••</summary>
                        <div><Link href={projectLink}>Open chapter</Link><Link href={`/creators/${project.owner_id}`}>Creator profile</Link></div>
                      </details>
                    </header>
                    <Link className="feed-cover" href={projectLink} aria-label={`Open ${project.title}`}>
                      {coverUrl
                        ? <Image src={coverUrl} alt={`${project.title} cover`} width={420} height={560} unoptimized />
                        : <div className="feed-cover-empty"><span>{project.title.slice(0, 1).toUpperCase()}</span><small>No artwork yet</small></div>}
                      <span className="feed-cover-genre">{project.genre}</span>
                      <span className="feed-cover-cta">Read {latestChapter?.title ?? "chapter"} <ArrowRight size={14} /></span>
                    </Link>
                    <div className="feed-card-body">
                      <Link href={projectLink}><h2>{project.title}</h2></Link>
                      {project.description && <p className="feed-description">{project.description}</p>}
                      {latestChapter && <Link className="feed-chapter" href={projectLink}>{latestChapter.title} <ArrowUpRight size={13} /></Link>}
                      <div className="feed-actions">
                        <OptimisticLikeButton key={project.id} projectId={project.id} initialLiked={liked} initialCount={projectLikes.length} />
                        <span className="feed-action"><MessageCircle size={16} /> {projectComments.length}</span>
                        {user && user.id !== project.owner_id && (
                          connection?.status === "accepted" ? (
                            <Link className="feed-connect-link" href={`/messages/${project.owner_id}`}>Message creator</Link>
                          ) : connection?.status === "pending" ? (
                            <Link className="feed-connect-link" href="/notifications">{connection.requested_by === user.id ? "Request sent" : "Respond to request"}</Link>
                          ) : connection?.status === "declined" && connection.requested_by !== user.id ? (
                            <span className="feed-connect-link feed-connect-disabled">Request declined</span>
                          ) : (
                            <form action={requestCreatorConnection} className="feed-connect-form">
                              <input type="hidden" name="creator_id" value={project.owner_id} />
                              <PendingSubmitButton className="feed-connect-link" pendingLabel="Sending…"><UserPlus size={14} aria-hidden="true" />{connection?.status === "declined" ? "Request again" : "Connect"}</PendingSubmitButton>
                            </form>
                          )
                        )}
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
                      {user && user.id !== project.owner_id && <CreatorSafetyControls creatorId={project.owner_id} targetType="project" targetId={project.id} />}
                      {user ? (
                        <form action={addProjectComment} className="feed-comment-form">
                          <input type="hidden" name="project_id" value={project.id} />
                          <input name="body" maxLength={1000} placeholder="Add a comment" aria-label={`Comment on ${project.title}`} required />
                          <PendingSubmitButton pendingLabel="Posting…"><Send size={14} aria-hidden="true" />Post</PendingSubmitButton>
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
          <div className="feed-empty"><span className="eyebrow">{query || genre ? "No matching stories" : "No published work"}</span><h2>{query || genre ? "Try adjusting your search or filters." : "The feed is ready for the first release."}</h2>{query || genre ? <Link className="button button-quiet" href="/feed"><Filter size={14} aria-hidden="true" />Clear filters</Link> : user && <Link className="button button-dark" href="/dashboard"><ArrowUpRight size={14} aria-hidden="true" />Open workspace</Link>}</div>
        )}
      </main>
    </>
  );
}
