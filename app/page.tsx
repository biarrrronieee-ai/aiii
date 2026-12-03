import Link from "next/link";
import { ArrowRight, ArrowUpRight, BookOpen, Layers3, PenLine } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { FeaturedChaptersCarousel, type FeaturedChapter } from "@/components/featured-chapters-carousel";
import { TryStudioSandbox } from "@/components/try-studio-sandbox";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/utils";

const steps = [
  { number: "01", title: "Develop the story", text: "Organize scripts, chapters, and scene details in a clear, distraction-free workspace.", icon: PenLine },
  { number: "02", title: "Create every page", text: "Draw directly, import artwork, and move between writing and illustration without switching tools.", icon: Layers3 },
  { number: "03", title: "Publish with control", text: "Review each chapter and share a polished reader experience when the work is ready.", icon: BookOpen },
];

async function loadFeaturedChapters(): Promise<FeaturedChapter[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data: projects, error } = await supabase.from("projects")
    .select("id,title,slug,genre,owner_id,chapters(id,chapter_number,title,status,published_at,pages(artwork_path))")
    .eq("status", "published")
    .order("updated_at", { ascending: false })
    .limit(24);
  if (error) throw new Error("Unable to load featured chapters.");

  const chapters = (projects ?? []).flatMap((project) =>
    (project.chapters ?? [])
      .filter((chapter) => chapter.status === "published")
      .map((chapter) => ({ project, chapter }))
  ).sort((a, b) => (b.chapter.published_at ?? "").localeCompare(a.chapter.published_at ?? "")).slice(0, 8);

  const creatorIds = [...new Set(chapters.map(({ project }) => project.owner_id))];
  const { data: creators, error: creatorsError } = creatorIds.length
    ? await supabase.from("creator_profiles").select("id,display_name").in("id", creatorIds)
    : { data: [], error: null };
  if (creatorsError) throw new Error("Unable to load featured creators.");
  const creatorNames = new Map((creators ?? []).map((creator) => [creator.id, creator.display_name]));

  return Promise.all(chapters.map(async ({ project, chapter }) => {
    const artworkPath = chapter.pages?.find((page) => page.artwork_path)?.artwork_path;
    let imageUrl: string | null = null;
    if (artworkPath) {
      const { data, error: imageError } = await supabase.storage.from("artwork").createSignedUrl(artworkPath, 3600);
      if (imageError) throw new Error("Unable to load featured artwork.");
      imageUrl = data.signedUrl;
    }
    return {
      title: project.title,
      chapterTitle: chapter.title,
      genre: project.genre,
      creator: creatorNames.get(project.owner_id) || "Creator",
      creatorHref: `/creators/${project.owner_id}`,
      imageUrl,
      href: `/read/${project.slug}/${chapter.chapter_number}`,
    };
  }));
}

async function loadCurrentUser() {
  if (!isSupabaseConfigured()) return null;
  return getCurrentUser();
}

export default async function HomePage() {
  const [featuredChapters, user] = await Promise.all([loadFeaturedChapters(), loadCurrentUser()]);
  const workspaceHref = user ? "/dashboard" : "/signup";
  const workspaceLabel = user ? "Open workspace" : "Create account";
  const demoHref = user ? "/feed" : "/try-studio";
  const demoLabel = user ? "Explore published stories" : "Try without signing up";
  return (
    <main>
      <SiteHeader currentUser={user} currentMode="studio" />
      <section className="hero-section">
        <div className="hero-copy">
          <div className="hero-kicker"><span className="kicker-star">✳</span> CREATOR WORKSPACE</div>
          <h1>From first IDEA<br />to <em>finished chapter.</em></h1>
          <p className="hero-description">Plan stories, sketch pages, and publish chapters in one focused studio built for independent manga and manhwa creators.</p>
          <div className="hero-ctas">
            <Link href={demoHref} className="button button-quiet button-large">{demoLabel} <ArrowRight size={17} /></Link>
            <Link href={workspaceHref} className="button button-dark button-large">{workspaceLabel} <ArrowUpRight size={17} /></Link>
          </div>
          <div className="hero-proof"><p>{user ? <>Return to your projects and continue creating.<br /><b>Your work stays private until you publish.</b></> : <>Explore the editor, arrange panels, and preview a chapter.<br /><b>Your sandbox work stays in this browser.</b></>}</p></div>
        </div>
        {user
          ? <div className="hero-preview"><div className="hero-workspace-card"><span className="eyebrow">YOUR CREATOR WORKSPACE</span><h2>Pick up where your story left off.</h2><p>Your projects, scripts, artwork, and publishing tools are ready in one place.</p><Link className="button button-dark" href="/dashboard">Go to your projects <ArrowRight size={16} /></Link></div></div>
          : <div className="hero-preview" aria-label="Interactive preview of the creator studio"><TryStudioSandbox compact /></div>}
      </section>
      <div className="ticker" aria-label="Studio features"><div className="ticker-track"><span>WRITE WITH INTENTION</span><i>✳</i><span>DRAW YOUR OWN WORLD</span><i>✳</i><span>PUBLISH AT YOUR PACE</span><i>✳</i><span>WRITE WITH INTENTION</span><i>✳</i><span>DRAW YOUR OWN WORLD</span><i>✳</i><span>PUBLISH AT YOUR PACE</span></div></div>
      <section className="intro-section" id="features">
        <div><span className="eyebrow">A complete creator workspace</span><h2>Manage the full process,<br /><em>from script to release.</em></h2></div>
        <div className="intro-aside"><p>MangaManhwa Studio brings your writing, sketches, and finished chapters under one roof — so you can spend less time organizing and more time creating.</p><Link className="text-link" href="/creators">Meet the creators <ArrowRight size={15} /></Link></div>
      </section>
      <section className="steps-section" id="how-it-works">
        {steps.map(({ number, title, text, icon: Icon }) => (
          <article className="step-card" key={number}>
            <div className="step-top"><span>{number} / 03</span><Icon size={20} strokeWidth={1.6} /></div>
            <h3>{title}</h3><p>{text}</p>
            <Link className="step-preview-link" href={demoHref}>{user ? "Explore published stories" : "Try this in the studio"} <ArrowRight size={14} /></Link>
          </article>
        ))}
      </section>
      <section className="featured-section" aria-labelledby="featured-heading">
        <div className="featured-heading">
          <div><span className="eyebrow">Made by the community</span><h2 id="featured-heading">Featured chapters</h2><p>Read the latest work from independent creators.</p></div>
          <div className="featured-actions"><Link href="/creators" className="text-link">Meet creators <ArrowRight size={15} /></Link><Link href="/feed" className="button button-quiet">Explore feed <ArrowUpRight size={15} /></Link></div>
        </div>
        {featuredChapters.length ? <FeaturedChaptersCarousel chapters={featuredChapters} /> : (
          <div className="featured-empty">
            <span className="featured-empty-mark"><BookOpen size={22} /></span>
            <div><strong>New stories are on their way.</strong><p>Browse the creator directory, or start a project and share your first chapter.</p></div>
            <Link className="button button-dark" href={workspaceHref}>{workspaceLabel} <ArrowUpRight size={15} /></Link>
          </div>
        )}
      </section>
      <section className="closing-cta">
        <div className="closing-orbit">✳</div>
        <span className="eyebrow">Start a new project</span>
        <h2>Create your next<br /><em>chapter today.</em></h2>
        <Link href={workspaceHref} className="button button-dark button-large">{workspaceLabel} <ArrowUpRight size={17} /></Link>
      </section>
      <footer className="site-footer"><Link href="/" className="brand"><span className="brand-mark"><PenLine size={15} /></span>MangaManhwa<span className="brand-light"> Studio</span></Link><span>Made for stories still finding their shape.</span><Link href="/community-guidelines">Community guidelines</Link><span>© 2026 MangaManhwa Studio</span></footer>
    </main>
  );
}
