export default function Loading() {
  return (
    <main className="route-loading" role="status" aria-label="Loading workspace" aria-busy="true">
      <div className="loading-skeleton-bar" />
      <div className="loading-skeleton-content">
        <div className="loading-skeleton-sidebar"><i /><i /><i /><i /></div>
        <div className="loading-skeleton-canvas"><i /><i /><i /></div>
      </div>
    </main>
  );
}
