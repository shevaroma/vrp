/** A message with the names of fields and values, marked with backticks, as code. */
export function Message({ text }: { text: string }) {
  return text.split("`").map((part, position) =>
    position % 2 === 1 ? (
      <code
        key={position}
        className="rounded bg-current/8 px-1 py-px font-mono text-[0.92em] break-words"
      >
        {part}
      </code>
    ) : (
      part
    ),
  );
}
