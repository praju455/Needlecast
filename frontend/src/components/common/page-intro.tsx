import type { ReactNode } from "react";

export function PageIntro({
  title,
  description,
  eyebrow,
  aside,
}: {
  title: string;
  description: string;
  eyebrow?: string;
  aside?: ReactNode;
}) {
  return (
    <header className="page-intro border-b border-rule pb-4 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="nc-eyebrow text-accent mb-1.5">{eyebrow}</p>}
        <h1>{title}</h1>
        <p className="m-0 text-sm text-muted max-w-2xl">{description}</p>
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </header>
  );
}
