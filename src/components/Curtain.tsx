/** Covers the page while the scene loads, then fades. Plain markup, so it can show at once. */
export default function Curtain({ open = false }: { open?: boolean }) {
  return (
    <div role="status" aria-hidden={open}
      className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-5 bg-neutral-950 text-white/90 transition-opacity duration-1000 motion-reduce:transition-none ${open ? "invisible opacity-0 [transition-property:opacity,visibility]" : "opacity-100"}`}>
      <img src="/gold-bar.png?v=2" alt="" width={72} height={72} className={open ? "" : "animate-pulse motion-reduce:animate-none"} />
      <span className="text-xs tracking-[0.25em]">{open ? "" : "Loading"}</span>
    </div>
  );
}
