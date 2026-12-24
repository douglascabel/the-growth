import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import Curtain from "@/components/Curtain";
import { robotUrl, skyUrl } from "@/lib/scene-assets";
import TitleCard from "@/components/TitleCard";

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
    links: [robotUrl, skyUrl].map(href => ({ rel: "preload", href, as: "fetch" as const, crossOrigin: "anonymous" as const })),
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
  // Should a file fail to arrive, show what there is.
  useEffect(() => { const timer = setTimeout(reveal, 30_000); return () => clearTimeout(timer); }, [reveal]);
  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-neutral-950">
      <Suspense fallback={null}><GrowthScene onReady={reveal} /></Suspense>
      <Curtain open={ready} />
      <TitleCard />
      <p className="pointer-events-none absolute bottom-20 left-6 sm:bottom-5 text-xs text-gold [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">
        Drag to orbit · scroll or pinch to zoom
      </p>
    </main>
  );
}
