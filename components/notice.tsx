export function Notice({ error, message }: { error?: string; message?: string }) {
  if (error) return <p className="notice notice-error" role="alert">{error}</p>;
  if (message) return <p className="notice notice-success" role="status">{message}</p>;
  return null;
}
