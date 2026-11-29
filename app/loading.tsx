import { LoaderCircle } from "lucide-react";

export default function Loading() {
  return (
    <main className="route-loading" role="status" aria-live="polite">
      <LoaderCircle className="spin" size={24} aria-hidden="true" />
      <span>Loading your studio…</span>
    </main>
  );
}
