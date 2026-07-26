import Link from "next/link";
import { HorizonGlyph } from "@/components/Wordmark";

/**
 * The button partner sites show.
 *
 * Understated on purpose. An outline, a small mark, one line of text. It should
 * sit quietly on somebody else's minimalist site rather than advertise Frontier.
 * The standalone version partner sites embed lives in public/frontier-button.js
 * and is styled to match this exactly.
 */
export function SignInWithFrontier({
  href,
  label = "Sign in with Frontier",
}: {
  href: string;
  label?: string;
}) {
  return (
    <Link className="btn btn-quiet" href={href}>
      <HorizonGlyph className="glyph" />
      {label}
    </Link>
  );
}
