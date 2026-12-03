import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { BookmarkButton } from "@/components/bookmark-button";
import { ReadingProgressTracker } from "@/components/reading-progress-tracker";
import { CreatorSafetyControls } from "@/components/creator-safety-controls";

export const dynamic = "force-dynamic";

export default async function ReaderPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; chapter: string }>;
  searchParams: Promise<{ preview?: string; layout?: string }>;
}) {
  const [{ slug, chapter: chapterParam }, { preview, layout }] = await Promise.all([params, searchParams]);
  const chapterNumber = Number(chapterParam);
  if (!Number.isInteger(chapterNumber) || chapterNumber < 1) notFound();
  const supabase = await createClient();
  const [{ data: { user } }, { data: project }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("projects").select("id,title,slug,description,genre,owner_id,status").eq("slug", slug).maybeSingle(),
  ]);
  if (!project) notFound();
  const isOwner = user?.id === project.owner_id;
  const { data: collaborator, error: collaboratorError } = user && !isOwner
    ? await supabase.from("project_collaborators").select("user_id").eq("project_id", project.id).eq("user_id", user.id).maybeSingle()
    : { data: null, error: null };
  if (collaboratorError) throw new Error("Unable to verify project preview access.");
  const previewMode = preview === "1" && (isOwner || Boolean(collaborator));
  const mobilePreview = layout === "mobile";
  if (project.status !== "published" && !previewMode) notFound();
  const [{ data: chapter }, { data: chapters }] = await Promise.all([
    (previewMode
      ? supabase.from("chapters").select("id,title,chapter_number,published_at,status").eq("project_id", project.id).eq("chapter_number", chapterNumber).maybeSingle()
      : supabase.from("chapters").select("id,title,chapter_number,published_at,status").eq("project_id", project.id).eq("chapter_number", chapterNumber).eq("status", "published").maybeSingle()),
    (previewMode
      ? supabase.from("chapters").select("chapter_number,title,status").eq("project_id", project.id).order("chapter_number")
      : supabase.from("chapters").select("chapter_number,title,status").eq("project_id", project.id).eq("status", "published").order("chapter_number")),
  ]);
  if (!chapter) notFound();
  const { data: pages, error } = await supabase.from("pages").select("id,page_number,artwork_path").eq("chapter_id", chapter.id).order("page_number");
  if (error) throw new Error("Unable to load this chapter.");
  const { data: dialogueRows, error: dialogueError } = await supabase.rpc("get_chapter_dialogue", {
    target_chapter_id: chapter.id,
  });
  if (dialogueError) throw new Error("Unable to load chapter dialogue.");
  const dialogueByPage = new Map<string, string | null>((dialogueRows ?? []).map((row: { page_id: string; dialogue: string | null }) => [row.page_id, row.dialogue] as const));
  const { data: processAssets, error: processAssetsError } = await supabase.from("chapter_process_assets")
    .select("id,image_path,caption")
    .eq("chapter_id", chapter.id)
    .order("created_at", { ascending: true });
  if (processAssetsError) throw new Error("Unable to load creator process artwork.");
  const processArtwork = await Promise.all((processAssets ?? []).map(async (asset) => {
    const { data, error: processImageError } = await supabase.storage.from("artwork").createSignedUrl(asset.image_path, 3600);
    if (processImageError) throw new Error("Unable to load creator process artwork.");
    return { ...asset, image: data.signedUrl };
  }));
  const currentIndex = chapters?.findIndex((item) => item.chapter_number === chapterNumber) ?? -1;
  const previous = currentIndex > 0 ? chapters?.[currentIndex - 1] : null;
  const next = chapters?.[currentIndex + 1] ?? null;
  const artwork = await Promise.all((pages ?? []).map(async (page) => {
    if (!page.artwork_path) return { ...page, dialogue: dialogueByPage.get(page.id) ?? null, image: null };
    const { data, error: artworkError } = await supabase.storage.from("artwork").createSignedUrl(page.artwork_path, 3600);
    if (artworkError) throw new Error("Unable to load artwork for this chapter.");
    return { ...page, dialogue: dialogueByPage.get(page.id) ?? null, image: data?.signedUrl ?? null };
  }));
  const [{ data: creator, error: creatorError }, { data: bookmark, error: bookmarkError }, { data: blocked, error: blockError }] = await Promise.all([
    supabase.from("creator_profiles").select("display_name").eq("id", project.owner_id).maybeSingle(),
    user && project.status === "published"
      ? supabase.from("project_bookmarks").select("project_id").eq("user_id", user.id).eq("project_id", project.id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    user && user.id !== project.owner_id
      ? supabase.from("user_blocks").select("blocked_id").eq("blocker_id", user.id).eq("blocked_id", project.owner_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (creatorError || bookmarkError || blockError) throw new Error("Unable to load reader profile options.");
  if (blocked) notFound();
  return (
    <main className={`reader-page${mobilePreview ? " reader-mobile-preview" : ""}`}>
      <header className="reader-header"><Link href="/" className="reader-brand"><span className="brand-mark">✳</span><span>MangaManhwa<span className="brand-light"> Studio</span></span></Link><Link href={`/read/${project.slug}/${chapterNumber}`} className="reader-series">{project.title}</Link><span className="reader-genre">{project.genre}</span></header>
      {previewMode && <div className="preview-banner">Private preview — only you can see this draft.</div>}
      <section className="reader-heading"><Link href="/feed" className="reader-back">‹ &nbsp;Back to discover</Link><span className="eyebrow">A story by an independent creator</span><h1>{project.title}</h1><p>{chapter.title}</p><Link className="reader-creator-link" href={`/creators/${project.owner_id}`}>by {creator?.display_name || "Creator"}</Link><span className="reader-chapter-label">CHAPTER {String(chapter.chapter_number).padStart(2, "0")}</span>
        {user && project.status === "published" && <BookmarkButton projectId={project.id} initialSaved={Boolean(bookmark)} />}
        {user && user.id !== project.owner_id && project.status === "published" && <CreatorSafetyControls creatorId={project.owner_id} targetType="project" targetId={project.id} />}
      </section>
      <div className="reader-pages">
        {user && project.status === "published" && <ReadingProgressTracker projectId={project.id} chapterId={chapter.id} />}
        {artwork?.length ? artwork.map((page) => (
          <article className="reader-page-art" key={page.id} id={`page-${page.page_number}`} data-reader-page={page.page_number}>
            {page.image ? <Image src={page.image} alt={`${project.title}, ${chapter.title}, page ${page.page_number}`} width={760} height={1040} unoptimized style={{ width: "100%", height: "auto" }} /> : <div className="reader-art-missing"><span>✳</span><p>Artwork for page {page.page_number} is not available.</p></div>}
            {page.dialogue && <div className="reader-dialogue">{page.dialogue.split("\n").map((line: string, index: number) => <p key={`${index}-${line}`}>{line || "\u00a0"}</p>)}</div>}
          </article>
        )) : <div className="reader-empty">This chapter does not have any pages yet.</div>}
      </div>
      {processArtwork.length > 0 && (
        <section className="reader-process" aria-labelledby="reader-process-heading">
          <span className="eyebrow">FROM THE CREATOR</span>
          <h2 id="reader-process-heading">Behind the chapter</h2>
          <p>Early sketches and process notes shared by the creator.</p>
          <div className="reader-process-grid">
            {processArtwork.map((asset) => (
              <figure key={asset.id}>
                <Image src={asset.image} alt={asset.caption || "Creator process artwork"} width={620} height={440} unoptimized />
                {asset.caption && <figcaption>{asset.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      )}
      <nav className="reader-chapter-nav" aria-label="Chapter navigation">
        {previous ? <Link href={`/read/${project.slug}/${previous.chapter_number}${previewMode ? `?preview=1${mobilePreview ? "&layout=mobile" : ""}` : ""}`}><ChevronLeft size={17} /><span><small>PREVIOUS</small>{previous.title}</span></Link> : <span className="reader-nav-placeholder">You’re at the beginning</span>}
        <span className="reader-nav-count">{currentIndex + 1} <i>/</i> {chapters?.length ?? 0}</span>
        {next ? <Link href={`/read/${project.slug}/${next.chapter_number}${previewMode ? `?preview=1${mobilePreview ? "&layout=mobile" : ""}` : ""}`}><span><small>NEXT CHAPTER</small>{next.title}</span><ChevronRight size={17} /></Link> : <span className="reader-nav-placeholder">You’re all caught up</span>}
      </nav>
      <footer className="reader-footer">A story shared on <Link href="/">MangaManhwa Studio</Link>. Every page begins with a creator.</footer>
    </main>
  );
}
