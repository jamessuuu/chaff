import { DocsNav } from "@/components/DocsNav";

/** Shared chrome for every /docs/* page: the nav, the title, and a one-line dek — kept identical across pages so /docs reads as one document, not seven disconnected ones. */
export function DocsPage({
  current,
  title,
  dek,
  children,
}: {
  current: string;
  title: string;
  dek: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <DocsNav current={current} />
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 max-w-2xl leading-relaxed text-ink/80">{dek}</p>
      <div className="mt-10 grid gap-8">{children}</div>
    </div>
  );
}
