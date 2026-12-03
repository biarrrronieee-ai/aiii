import Image from "next/image";
import Link from "next/link";
import { Search } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function CreatorsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ q: rawQuery }, supabase] = await Promise.all([searchParams, createClient()]);
  const query = (rawQuery ?? "").normalize("NFKC").replace(new RegExp("[^\\p{L}\\p{N}\\s-]", "gu"), "").trim().slice(0, 80);
  const { data: { user } } = await supabase.auth.getUser();
  const blocksPromise = user
    ? supabase.from("user_blocks").select("blocked_id").eq("blocker_id", user.id)
    : Promise.resolve({ data: [], error: null });
  let creators: Array<{ id: string; display_name: string; bio: string; avatar_url: string | null }> = [];
  let projects: Array<{ owner_id: string; id: string }> = [];
  if (query) {
    const { data, error } = await supabase.from("creator_profiles").select("id,display_name,bio,avatar_url")
      .ilike("display_name", `%${query}%`).order("display_name").limit(200);
    if (error) throw new Error("Unable to search creators.");
    creators = data ?? [];
    if (creators.length) {
      const { data: publishedProjects, error: publishedProjectsError } = await supabase.from("projects")
        .select("owner_id,id").eq("status", "published").in("owner_id", creators.map((creator) => creator.id)).limit(1000);
      if (publishedProjectsError) throw new Error("Unable to load creators’ published work.");
      projects = publishedProjects ?? [];
    }
    const publishedOwners = new Set(projects.map((project) => project.owner_id));
    creators = creators.filter((creator) => publishedOwners.has(creator.id));
  } else {
    const { data, error } = await supabase.from("projects").select("owner_id,id").eq("status", "published")
      .order("updated_at", { ascending: false }).limit(200);
    if (error) throw new Error("Unable to load creators.");
    projects = data ?? [];
    const ownerIds = [...new Set(projects.map((project) => project.owner_id))];
    if (ownerIds.length) {
      const { data: directory, error: directoryError } = await supabase.from("creator_profiles")
        .select("id,display_name,bio,avatar_url").in("id", ownerIds).order("display_name").limit(80);
      if (directoryError) throw new Error("Unable to load creator profiles.");
      creators = directory ?? [];
    }
  }
  const { data: blocks, error: blocksError } = await blocksPromise;
  if (blocksError) throw new Error("Unable to load blocked creators.");
  const blockedIds = new Set((blocks ?? []).map((block) => block.blocked_id));
  const projectCounts = new Map<string, number>();
  for (const project of projects ?? []) projectCounts.set(project.owner_id, (projectCounts.get(project.owner_id) ?? 0) + 1);
  const visibleCreators = (creators ?? []).filter((creator) => !blockedIds.has(creator.id));

  return (
    <>
      <SiteHeader />
      <main className="directory-page">
        <header className="directory-heading">
          <span className="eyebrow">Community</span>
          <h1>Find your next favorite creator.</h1>
          <p>Search creators with published stories and explore their work.</p>
        </header>
        <form className="directory-search" action="/creators" role="search">
          <Search size={18} aria-hidden />
          <input type="search" name="q" defaultValue={query} maxLength={80} placeholder="Search creator names" aria-label="Search creator names" />
          <button type="submit" className="button button-dark"><Search size={14} aria-hidden="true" />Search</button>
        </form>
        <p className="directory-result-count">{visibleCreators.length} creator{visibleCreators.length === 1 ? "" : "s"} found</p>
        {visibleCreators.length ? (
          <section className="creator-grid" aria-label="Creator search results">
            {visibleCreators.map((creator) => (
              <Link href={`/creators/${creator.id}`} className="creator-card" key={creator.id}>
                {creator.avatar_url
                  ? <Image className="creator-avatar" src={creator.avatar_url} alt="" width={64} height={64} unoptimized />
                  : <span className="creator-avatar creator-avatar-fallback">{creator.display_name.slice(0, 1).toUpperCase()}</span>}
                <span className="creator-card-copy"><strong>{creator.display_name}</strong><small>{projectCounts.get(creator.id) ?? 0} published project{projectCounts.get(creator.id) === 1 ? "" : "s"}</small>
                  {creator.bio && <span>{creator.bio}</span>}
                </span>
              </Link>
            ))}
          </section>
        ) : (
          <div className="directory-empty"><h2>No creators found</h2><p>Try a different name, or check back as more creators publish their work.</p></div>
        )}
      </main>
    </>
  );
}
