import Link from "next/link";
import type { Metadata } from "next";
import { Masthead, Colophon } from "@/components/Chrome";

export const metadata: Metadata = { title: "Request stopped" };

const REASONS: Record<string, string> = {
  invalid_request:
    "Something in the request changed between the consent screen and the approval. Frontier did not issue a code.",
  access_denied: "The request was declined.",
  server_error: "Frontier could not finish the request. Nothing was granted.",
};

export default async function AuthorizeErrorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const reason = typeof params.reason === "string" ? params.reason : "invalid_request";

  return (
    <>
      <div className="shell">
        <Masthead signedIn={false} />
      </div>
      <main className="shell" style={{ padding: "5rem 0" }}>
        <div className="measure stack rise" style={{ maxWidth: "28rem" }}>
          <p className="label">Request stopped</p>
          <h1 style={{ fontSize: "clamp(1.7rem, 4vw, 2.2rem)" }}>Nothing was granted</h1>
          <p className="lede">{REASONS[reason] ?? REASONS.invalid_request}</p>
          <p>
            <Link href="/dashboard">Go to your dashboard</Link>
          </p>
        </div>
      </main>
      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
