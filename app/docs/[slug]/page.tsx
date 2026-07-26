import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { marked } from "marked";
import { Masthead, Colophon } from "@/components/Chrome";

/**
 * The documentation is markdown in /docs, rendered here.
 *
 * One source of truth: the same files are readable in the repository and on the
 * site. Reading happens at build time, so nothing touches the filesystem at
 * request time.
 */

const DOCS_DIR = join(process.cwd(), "docs");

const TITLES: Record<string, { title: string; blurb: string }> = {
  "user-guide": {
    title: "User guide",
    blurb: "Signing up, connecting a key, choosing a model, and withdrawing access.",
  },
  partners: {
    title: "Partner integration",
    blurb: "Both OAuth flows, the proxy endpoint, and the model rule you need to design around.",
  },
  architecture: {
    title: "Architecture and security",
    blurb: "How it is built, why Vault, what is logged, and what is not.",
  },
};

export const dynamic = "force-static";

export async function generateStaticParams() {
  const entries = await readdir(DOCS_DIR);
  return entries
    .filter((name) => name.endsWith(".md"))
    .map((name) => ({ slug: name.replace(/\.md$/, "") }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return { title: TITLES[slug]?.title ?? "Documentation" };
}

export default async function DocPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  if (!/^[a-z0-9-]+$/.test(slug)) notFound();

  let source: string;
  try {
    source = await readFile(join(DOCS_DIR, `${slug}.md`), "utf8");
  } catch {
    notFound();
  }

  // The markdown is written in this repository, not supplied by anyone, so
  // rendering it as HTML is not an injection surface.
  const html = await marked.parse(source, { gfm: true, breaks: false });
  const meta = TITLES[slug];

  return (
    <>
      <div className="shell">
        <Masthead signedIn={false} />
      </div>

      <main className="shell" style={{ padding: "2.5rem 0 0" }}>
        <div className="measure rise" style={{ maxWidth: "38rem" }}>
          <p className="label">Documentation</p>
          {meta ? (
            <p className="fine" style={{ marginTop: "0.6rem" }}>
              {meta.blurb}
            </p>
          ) : null}
          <hr className="horizon" style={{ margin: "1.5rem 0 0" }} />
        </div>

        <article
          className="prose rise rise-2"
          dangerouslySetInnerHTML={{ __html: html }}
        />

        <p className="fine" style={{ paddingTop: "3rem" }}>
          <Link href="/docs">All documentation</Link>
        </p>
      </main>

      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
