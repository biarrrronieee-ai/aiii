import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { TryStudioSandbox } from "@/components/try-studio-sandbox";

export default function TryStudioPage() {
  return (
    <>
      <SiteHeader currentMode="studio" />
      <main className="try-studio-page">
        <Link className="try-studio-back" href="/"><ArrowLeft size={15} /> Back to home</Link>
        <div className="try-studio-intro">
          <span className="eyebrow">NO ACCOUNT NEEDED</span>
          <h1>Make a page before you sign up.</h1>
          <p>Draft a scene, arrange panels, sketch, and preview it as a reader. Your sandbox stays in this browser and is never published.</p>
        </div>
        <TryStudioSandbox />
      </main>
    </>
  );
}
