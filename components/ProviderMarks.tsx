/**
 * Provider marks, drawn in one colour so they sit quietly next to the text.
 * Both are simplified to read at 16 pixels rather than reproduce a brand sheet.
 */

export function GitHubMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      style={{ width: "1.05em", height: "1.05em", flex: "none" }}
    >
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function GoogleMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      style={{ width: "1.05em", height: "1.05em", flex: "none" }}
    >
      <path d="M8 3.2c1.28 0 2.16.55 2.66 1.02l1.94-1.9C11.42 1.22 9.87.5 8 .5A7.5 7.5 0 0 0 1.3 4.64l2.26 1.75A4.48 4.48 0 0 1 8 3.2Z" />
      <path d="M15.3 8.17c0-.53-.05-1.05-.14-1.54H8v3.02h4.1a3.5 3.5 0 0 1-1.52 2.3l2.2 1.71c1.29-1.19 2.03-2.95 2.03-5.03l-.51-.46Z" />
      <path d="M3.56 9.61a4.5 4.5 0 0 1-.24-1.44c0-.5.09-.99.24-1.44L1.3 4.98a7.5 7.5 0 0 0 0 6.7l2.26-2.07Z" />
      <path d="M8 15.5c2.03 0 3.73-.67 4.98-1.82l-2.2-1.7c-.6.41-1.4.71-2.78.71a4.48 4.48 0 0 1-4.44-3.19L1.3 11.32A7.5 7.5 0 0 0 8 15.5Z" />
    </svg>
  );
}
