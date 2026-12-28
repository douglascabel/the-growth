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
    // The closed card keeps its size (most of a phone's screen), so the wrapper must let touches through to the scene.
    <div ref={root} data-overlay className="pointer-events-none absolute left-6 top-6 z-10 max-w-[calc(100vw-3rem)] text-white"
      onPointerEnter={(event) => { if (event.pointerType === "mouse") setOpen(true); }}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") setOpen(false); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <h1 className="pointer-events-auto w-fit touch-manipulation font-serif text-3xl tracking-tight text-shadow-overlay-title">
        <button type="button" aria-expanded={open} aria-controls="about-the-growth"
          onClick={() => setOpen(true)} onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) setOpen(true); }}
          className="cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-white/80">
          The Growth
        </button>
      </h1>
      {/* The padding bridges title and card, so the pointer can move from one to the other. */}
      <div id="about-the-growth" inert={!open}
        className={`w-[30rem] max-w-full pt-3 transition duration-200 motion-reduce:transition-none ${open ? "pointer-events-auto opacity-100" : "pointer-events-none -translate-y-1 opacity-0"}`}>
        <div className="max-h-[calc(100dvh-10rem)] touch-pan-y overflow-y-auto overscroll-contain rounded-lg border border-white/15 bg-neutral-800/70 p-5 text-sm leading-relaxed text-white/95 shadow-xl backdrop-blur-md">
          <p>
            The Growth is a sculptural installation in which a robot grasps gold bars to build a potentially
            infinite tower. Like a modern-day Sisyphus, the mechanism reproduces a sculptural readymade on a
            loop, one whose balance declines as its height progresses, progress that is in fact no progress at
            all, since the enterprise inexorably collapses. Before our eyes, the work rises, falls, and renews
            itself like a game of “Billionaire’s Jenga” played in solo mode by the robot, with Eros and Thanatos
            summoned as spectators to the match.
          </p>
          <p className="mt-3">
            As ludic as it is Luddite, the work invites us, not without humor, to interrogate the myth of
            infinite growth at the very moment when the advanced automation of our economies and societies
            raises serious questions about the validity of our social contract. A constructed and cautionary
            illustration of the process of capital accumulation, this sculptural staging brings to completion,
            through the means of the digital revolution, a movement begun with the Industrial Revolution.
          </p>
          <p className="mt-4 border-t border-white/20 pt-3 font-medium text-white">Filipe Vilas-Boas &amp; Douglas Cabel</p>
        </div>
      </div>
    </div>
  );
}
