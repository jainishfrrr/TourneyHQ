/** Shown while a lazily-loaded route chunk downloads. Visual only — no text, so it never reads as content. */
export function RouteFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center" role="status" aria-label="Loading">
      <div className="h-6 w-6 rounded-full border-2 border-border border-t-accent animate-spin" />
    </div>
  );
}
