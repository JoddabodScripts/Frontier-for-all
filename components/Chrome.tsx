import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";

export function Masthead({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="masthead">
      <Wordmark />
      <nav>
        <Link href="/docs/user-guide">Guide</Link>
        <Link href="/docs/partners">Partners</Link>
        <Link href="/docs/architecture">Architecture</Link>
        <Link href="/developers">Register an app</Link>
        <Link href={signedIn ? "/dashboard" : "/login"}>
          {signedIn ? "Dashboard" : "Sign in"}
        </Link>
      </nav>
    </header>
  );
}

export function Colophon() {
  return (
    <footer className="colophon">
      <span>Frontier for All. Your key, your model, your call.</span>
      <span className="row" style={{ gap: "1.25rem" }}>
        <Link href="/docs/user-guide">User guide</Link>
        <Link href="/docs/partners">Integration</Link>
        <Link href="/docs/architecture">Security</Link>
      </span>
    </footer>
  );
}
