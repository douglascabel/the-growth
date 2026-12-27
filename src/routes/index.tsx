import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, useCallback, useState } from "react";
import Curtain from "@/components/Curtain";
import { robotUrl } from "@/lib/scene-assets";
import TitleCard from "@/components/TitleCard";
import { TOUR } from "@/lib/tour-mode";

const ABOUT = "The Growth is a sculptural installation in which a robot grasps gold bars to build a potentially infinite tower.";

// The 3D code is fetched as soon as the page's own small script runs, never on the server.
const scene = typeof window === "undefined" ? null : import("@/components/GrowthScene");
const GrowthScene = lazy(() => scene ?? new Promise<never>(() => {}));

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "The Growth — Filipe Vilas-Boas & Douglas Cabel" },
      { name: "description", content: ABOUT },
      { property: "og:title", content: "The Growth — robotic sculpture" },
      { property: "og:description", content: ABOUT },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    // Fetched with the page rather than once the 3D code has arrived and asked for them.
    links: [robotUrl].map(href => ({ rel: "preload", href, as: "fetch" as const, crossOrigin: "anonymous" as const })),
  }),
  component: Index,
  pendingComponent: Pending,
  pendingMs: 0,
  pendingMinMs: 0,
});

/** Sent with the page itself, so there is something to see before any script has run. */
function Pending() {
  return <main className="relative h-dvh w-screen overflow-hidden bg-neutral-950"><Curtain /></main>;
}

function Index() {
  const [ready, setReady] = useState(false);
  const reveal = useCallback(() => setReady(true), []);
  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-neutral-950">
      <Suspense fallback={null}><GrowthScene onReady={reveal} /></Suspense>
      <Curtain open={ready} />
      <TitleCard />
      {!TOUR && <p className="pointer-events-none absolute bottom-20 left-6 sm:bottom-5 text-xs text-white text-shadow-overlay">
        Drag to orbit · scroll or pinch to zoom
      </p>}
    </main>
  );
}
