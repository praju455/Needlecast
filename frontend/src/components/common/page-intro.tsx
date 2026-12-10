export function PageIntro({
  title,
  description,
  eyebrow,
}: {
  title: string;
  description: string;
  eyebrow?: string;
}) {
  return (
    <header className="page-intro border-b border-rule pb-4">
      {eyebrow && <p className="nc-eyebrow text-accent mb-1.5">{eyebrow}</p>}
      <h1>{title}</h1>
      <p className="m-0 text-sm text-muted max-w-2xl">{description}</p>
    </header>
  );
}
