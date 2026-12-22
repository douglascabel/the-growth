import { useEffect, useRef, useState } from "react";

/**
 * The work's title. Hovering it, focusing it with the keyboard or tapping it opens a card that
 * introduces the installation and names its authors.
 */
export default function TitleCard() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", escape); };
  }, [open]);
  return (
    <div ref={root} className="absolute left-6 top-6 z-10 max-w-[calc(100vw-3rem)] text-foreground"
      onPointerEnter={(event) => { if (event.pointerType === "mouse") setOpen(true); }}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") setOpen(false); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <h1 className="font-serif text-3xl tracking-tight">
        <button type="button" aria-expanded={open} aria-controls="about-the-growth"
          onClick={() => setOpen(true)} onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) setOpen(true); }}
          className="cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          The Growth
        </button>
      </h1>
      {/* The padding bridges title and card, so the pointer can move from one to the other. */}
      <div id="about-the-growth" inert={!open}
        className={`w-80 max-w-full pt-3 transition duration-200 motion-reduce:transition-none ${open ? "opacity-100" : "pointer-events-none -translate-y-1 opacity-0"}`}>
        <div className="rounded-lg border border-border bg-background/90 p-5 text-sm leading-relaxed shadow-lg backdrop-blur">
          <p>
            An industrial robot gathers scattered gold bars and stacks them, three by three, into a tower.
            Once the tower is complete, the same robot starts pulling bars out of it, as in a game of Jenga,
            until the structure gives way.
          </p>
          <p className="mt-3">
            Then it picks up what has fallen and begins again. Every move and every fall is simulated live,
            so no two collapses are alike.
          </p>
          <p className="mt-4 border-t border-border pt-3 font-medium">Filipe Vilas-Boas &amp; Douglas Cabel</p>
        </div>
      </div>
    </div>
  );
}
