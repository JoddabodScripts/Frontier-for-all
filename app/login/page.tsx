import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Masthead, Colophon } from "@/components/Chrome";
import { LoginForm } from "@/app/login/LoginForm";
import { currentUser } from "@/lib/supabase/server";
import { enabledSocialProviders } from "@/lib/auth-providers";

export const metadata: Metadata = { title: "Sign in" };

/** Only ever redirect to a path on this site, never to an absolute URL. */
function safeNext(value: string | string[] | undefined): string {
  if (typeof value !== "string") return "/dashboard";
  if (!value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}

const PROBLEMS: Record<string, string> = {
  missing_code: "That link did not carry a sign in code. Ask for a fresh one.",
  link_expired: "That link has expired or was already used. Ask for a fresh one.",
  wrong_origin:
    "That link was opened on a different address from the one that asked for it, so this browser has nothing to match it against. If the link pointed at localhost when you expected the live site, the deployment's address needs adding to Supabase under Authentication, URL Configuration.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next);
  const problem =
    typeof params.error === "string" ? (PROBLEMS[params.error] ?? null) : null;
  const user = await currentUser();

  if (user) redirect(next);

  return (
    <>
      <div className="shell">
        <Masthead signedIn={false} />
      </div>

      <main className="shell" style={{ padding: "5rem 0" }}>
        <div className="measure stack rise" style={{ maxWidth: "26rem" }}>
          <p className="label">Frontier account</p>
          <h1 style={{ fontSize: "clamp(1.9rem, 4vw, 2.6rem)" }}>Sign in</h1>
          <p className="lede">
            {enabledSocialProviders().length > 0
              ? "Use an account you already have, or give an email address and Frontier sends a link. No password to remember either way."
              : "Enter your email and Frontier sends a link. No password to remember, and nothing to install."}
          </p>
          {problem ? <p className="notice">{problem}</p> : null}

          <LoginForm next={next} />
          <hr className="horizon" style={{ margin: "1rem 0" }} />
          <p className="fine">
            This is your identity into Frontier itself. It is separate from the AI
            provider key you connect afterwards, which Frontier stores encrypted
            and never shows to anyone, including the sites you sign in to.
          </p>
        </div>
      </main>

      <div className="shell">
        <Colophon />
      </div>
    </>
  );
}
