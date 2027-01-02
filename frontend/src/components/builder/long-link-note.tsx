interface LongLinkNoteProps {
  /** The plan doesn't even fit into the address of the page. */
  isLost: boolean;
  /** Null while the plan can't be saved. */
  onDownloadJson: (() => void) | null;
}

/** Leads to a file when a link can't be relied on. */
export function LongLinkNote({ isLost, onDownloadJson }: LongLinkNoteProps) {
  return (
    <p className="px-5 text-xs text-muted-foreground">
      {isLost
        ? "This plan is too large for the address of the page, so it is gone after a reload. Keep it as a file: "
        : "This plan makes a long link, which chat and mail programs may cut off. Share it as a file: "}
      {onDownloadJson ? (
        <button
          type="button"
          className="cursor-pointer font-medium text-foreground underline underline-offset-2"
          onClick={onDownloadJson}
        >
          Download the plan
        </button>
      ) : (
        "fix its mistakes, then download the JSON"
      )}
      .
    </p>
  );
}
