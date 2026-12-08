/** Coalesce layout notifications without doing SDK work inside ResizeObserver. */
export function observeMapSize(element: HTMLElement, resize: () => void): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};
  let frame: number | null = null;
  let width = 0;
  let height = 0;
  const observer = new ResizeObserver((entries) => {
    const box = entries[0]?.contentRect;
    if (!box) return;
    const nextWidth = Math.round(box.width);
    const nextHeight = Math.round(box.height);
    if (!nextWidth || !nextHeight || (width === nextWidth && height === nextHeight)) return;
    width = nextWidth;
    height = nextHeight;
    if (frame !== null) return;
    frame = requestAnimationFrame(() => { frame = null; resize(); });
  });
  observer.observe(element);
  return () => {
    observer.disconnect();
    if (frame !== null) cancelAnimationFrame(frame);
  };
}
