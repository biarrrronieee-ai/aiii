import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ReaderPage({ params }: { params: Promise<{ slug: string; chapter: string }> }) {
  const { slug, chapter: chapterParam } = await params;
  const chapterNumber = Number(chapterParam);
  if (!Number.isInteger(chapterNumber) || chapterNumber < 1) notFound();
  const supabase = await createClient();
  const { data: project } = await supabase.from("projects").select("id,title,slug,description,genre").eq("slug", slug).eq("status", "published").maybeSingle();
  if (!project) notFound();
  const [{ data: chapter }, { data: chapters }] = await Promise.all([
    supabase.from("chapters").select("id,title,chapter_number,published_at").eq("project_id", project.id).eq("chapter_number", chapterNumber).eq("status", "published").maybeSingle(),
    supabase.from("chapters").select("chapter_number,title").eq("project_id", project.id).eq("status", "published").order("chapter_number"),
  ]);
  if (!chapter) notFound();
  const { data: pages, error } = await supabase.from("pages").select("id,page_number,artwork_path,dialogue").eq("chapter_id", chapter.id).order("page_number");
  if (error) throw new Error("Unable to load this chapter.");
  const currentIndex = chapters?.findIndex((item) => item.chapter_number === chapterNumber) ?? -1;
  const previous = currentIndex > 0 ? chapters?.[currentIndex - 1] : null;
  const next = chapters?.[currentIndex + 1] ?? null;
  const artwork = await Promise.all((pages ?? []).map(async (page) => {
    if (!page.artwork_path) return { ...page, image: null };
    const { data, error: artworkError } = await supabase.storage.from("artwork").createSignedUrl(page.artwork_path, 3600);
    if (artworkError) throw new Error("Unable to load artwork for this chapter.");
    return { ...page, image: data?.signedUrl ?? null };
  }));
  return (
    <main className="reader-page">
      <header className="reader-header"><Link href="/" className="reader-brand"><span className="brand-mark">✳</span><span>MangaManhwa<span className="brand-light"> Studio</span></span></Link><Link href={`/read/${project.slug}/${chapterNumber}`} className="reader-series">{project.title}</Link><span className="reader-genre">{project.genre}</span></header>
      <section className="reader-heading"><Link href="/" className="reader-back">‹ &nbsp;Back to studio</Link><span className="eyebrow">A story by an independent creator</span><h1>{project.title}</h1><p>{chapter.title}</p><span className="reader-chapter-label">CHAPTER {String(chapter.chapter_number).padStart(2, "0")}</span></section>
      <div className="reader-pages">
        {artwork?.length ? artwork.map((page) => (
          <article className="reader-page-art" key={page.id}>
            {page.image ? <Image src={page.image} alt={`${project.title}, ${chapter.title}, page ${page.page_number}`} width={760} height={1040} unoptimized style={{ width: "100%", height: "auto" }} /> : <div className="reader-art-missing"><span>✳</span><p>Artwork for page {page.page_number} is not available.</p></div>}
            {page.dialogue && <div className="reader-dialogue">{page.dialogue.split("\n").map((line: string, index: number) => <p key={`${index}-${line}`}>{line || "\u00a0"}</p>)}</div>}
          </article>
        )) : <div className="reader-empty">This chapter does not have any pages yet.</div>}
      </div>
      <nav className="reader-chapter-nav" aria-label="Chapter navigation">
        {previous ? <Link href={`/read/${project.slug}/${previous.chapter_number}`}><ChevronLeft size={17} /><span><small>PREVIOUS</small>{previous.title}</span></Link> : <span className="reader-nav-placeholder">You’re at the beginning</span>}
        <span className="reader-nav-count">{currentIndex + 1} <i>/</i> {chapters?.length ?? 0}</span>
        {next ? <Link href={`/read/${project.slug}/${next.chapter_number}`}><span><small>NEXT CHAPTER</small>{next.title}</span><ChevronRight size={17} /></Link> : <span className="reader-nav-placeholder">You’re all caught up</span>}
      </nav>
      <footer className="reader-footer">A story shared on <Link href="/">MangaManhwa Studio</Link>. Every page begins with a creator.</footer>
    </main>
  );
}
