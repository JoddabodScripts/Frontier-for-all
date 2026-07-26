import Link from "next/link";
import type { Metadata } from "next";
import { Masthead, Colophon } from "@/components/Chrome";

export const metadata: Metadata = { title: "Documentation" };

const DOCS = [
  {
    slug: "user-guide",
    title: "User guide",
    blurb:
      "For people with a Frontier account. Connecting a provider key, choosing a model, per-app overrides, revoking access, and reading the audit log.",
  },
  {
    slug: "partners",
    title: "Partner integration",
    blurb:
      "For people building a site or a CLI. Registering an application, both OAuth flows, the proxy request and response shape, and why you cannot pick the model.",
  },
  {
    slug: "architecture",
    title: "Architecture and security",
    blurb:
      "Why the product is shaped this way, the token and revocation model, why Supabase Vault, and exactly what is and is not logged.",
  },
];

export default function DocsIndex() {
  return (
    <>
      <div className="shell">
        <Masthead signedIn={false} />
      </div>

      <main className="shell" style={{ padding: "3.5rem 0 0" }}>
        <div className="measure rise">
          <p className="label">Documentation</p>
          <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.6rem)" }}>Three pieces</h1>
          <p className="lede">
            One for people using Frontier, one for people integrating with it, and
            one for people who want to know how it holds a key.
          </p>
        </div>

        <ul className="rows bare rise rise-2" style={{ marginTop: "3rem" }}>
          {DOCS.map((doc) => (
            <li key={doc.slug} className="spread">
              <div className="measure" style={{ maxWidth: "32rem" }}>
                <h3 style={{ marginBottom: "0.4rem" }}>
                  <Link href={`/docs/${doc.slug}`}>{doc.title}</Link>
                </h3>
                <p className="fine" style={{ margin: 0 }}>
                  {doc.blurb}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </main>

      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
