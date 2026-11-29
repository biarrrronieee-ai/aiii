import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export default function CommunityGuidelinesPage() {
  return (
    <>
      <SiteHeader />
      <main className="guidelines-page">
        <span className="eyebrow">MangaManhwa Studio</span>
        <h1>Community guidelines</h1>
        <p className="guidelines-intro">A good community gives creators room to tell original stories and readers a welcoming place to enjoy them.</p>
        <section><h2>Share work you have the right to publish</h2><p>Post original work or material you are authorized to share. Do not upload artwork, writing, or other material that infringes someone else’s rights.</p></section>
        <section><h2>Treat people with respect</h2><p>Harassment, threats, hateful conduct, impersonation, and sharing another person’s private information are not welcome.</p></section>
        <section><h2>Keep content and conversations appropriate</h2><p>Do not use comments or messages for spam, scams, or abusive content. Respect other people’s boundaries and connection requests.</p></section>
        <section><h2>Help us keep the studio safe</h2><p>Use the report controls on a creator profile or project to flag a concern. You can block a creator to hide their work from your feed and search results. Reports are reviewed by the moderation team.</p></section>
        <p className="guidelines-footer">Need help with your own account? Visit <Link href="/settings">account settings</Link> or <Link href="/feed">return to Discover</Link>.</p>
      </main>
    </>
  );
}
