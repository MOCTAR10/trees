let known: boolean | null = null;

/** Can this browser draw the relief map with its graphics card? Otherwise the flat map takes over. */
export function hasGl(): boolean {
  if (known === null) {
    try {
      const context = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }) as WebGL2RenderingContext | null;
      known = context !== null;
      context?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      known = false;
    }
  }
  return known;
}
