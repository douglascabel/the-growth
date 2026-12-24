import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { Group } from "three";
import { mergeStatic } from "@/lib/merge-static";

/** Scenery that never moves or changes: its many small parts are drawn as a few merged meshes. */
export default function Still({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null);
  useLayoutEffect(() => (group.current ? mergeStatic(group.current) : undefined), []);
  return <group ref={group}>{children}</group>;
}
