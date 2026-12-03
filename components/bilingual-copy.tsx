export function BilingualCopy({
  english,
  filipino,
  className = "",
}: {
  english: string;
  filipino: string;
  className?: string;
}) {
  return (
    <span className={`bilingual-copy${className ? ` ${className}` : ""}`}>
      <span>{english}</span>
      <span className="bilingual-copy-filipino" lang="fil">{filipino}</span>
    </span>
  );
}
