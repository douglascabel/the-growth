import { createFileRoute } from "@tanstack/react-router";
import GrowthScene from "@/components/GrowthScene";
import TitleCard from "@/components/TitleCard";

const ABOUT = "The Growth is a sculptural installation in which a robot grasps gold bars to build a potentially infinite tower.";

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
  }),
  component: Index,
});

function Index() {
  return (
    <main className="relative h-screen w-screen overflow-hidden bg-background">
      <GrowthScene />
      <TitleCard />
      <p className="pointer-events-none absolute bottom-5 left-6 text-xs text-gold [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">
        Drag to orbit · scroll or pinch to zoom
      </p>
    </main>
  );
}
