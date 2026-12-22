import { createFileRoute } from "@tanstack/react-router";
import GrowthScene from "@/components/GrowthScene";
import TitleCard from "@/components/TitleCard";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "The Growth — Filipe Vilas-Boas & Douglas Cabel" },
      { name: "description", content: "The Growth in a concrete-floor gallery: a robot recovers scattered gold bars, builds a Jenga tower and carefully removes supports until physical collapse." },
      { property: "og:title", content: "The Growth — robotic sculpture" },
      { property: "og:description", content: "An autonomous robotic sculpture builds alternating gold-bar layers from a fallen pile, tests their balance and starts again after collapse." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="relative h-screen w-screen overflow-hidden bg-background">
      <GrowthScene />
      <TitleCard />
      <p className="pointer-events-none absolute bottom-5 left-6 text-xs text-white/85 [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">
        Drag to orbit · scroll or pinch to zoom
      </p>
    </main>
  );
}
