"use client";

import { useState } from "react";

/**
 * A code block with a copy button.
 *
 * Nothing is highlighted or reformatted. The point is that what you copy is
 * exactly what you paste, so the block shows the file verbatim.
 */
export function CopyBlock({
  code,
  filename,
}: {
  code: string;
  filename?: string;
}) {
  const [said, setSaid] = useState("Copy");

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setSaid("Copied");
    } catch {
      setSaid("Press ctrl C");
    }
    window.setTimeout(() => setSaid("Copy"), 2000);
  }

  return (
    <div className="codeblock">
      <div className="spread codeblock-bar">
        <span className="mono">{filename ?? ""}</span>
        <button className="btn-plain" type="button" onClick={() => void copy()}>
          {said}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}
