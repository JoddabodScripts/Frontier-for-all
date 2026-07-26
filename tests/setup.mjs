import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Everything the tests need that Next.js normally provides.
 *
 * Loaded with `--import` before any test file. There are two problems to solve
 * and neither is worth a dependency.
 *
 * The first is the `@/` alias. The application imports itself as `@/lib/...`,
 * which Next.js resolves from tsconfig `paths`. Node knows nothing about
 * tsconfig, so the hook below teaches it the one alias this project has and
 * nothing else. Import specifiers in TypeScript carry no extension, so each
 * candidate has to be probed.
 *
 * The second is in the npm script rather than here: `--conditions=react-server`.
 * Several modules under `lib/` import "server-only", whose default export
 * throws by design. The react-server condition resolves it to the empty module,
 * which is the same condition a React Server Component build uses. Without it a
 * test that touches `lib/models.ts` fails on import rather than on an assertion.
 */

const root = fileURLToPath(new URL("../", import.meta.url));
const CANDIDATES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function isFile(path) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() === true;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("@/")) return nextResolve(specifier, context);

    const base = join(root, specifier.slice(2));

    for (const suffix of CANDIDATES) {
      const candidate = base + suffix;
      if (isFile(candidate)) return nextResolve(pathToFileURL(candidate).href, context);
    }

    throw new Error(`Cannot resolve ${specifier} under ${root}`);
  },
});
