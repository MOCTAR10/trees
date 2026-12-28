type Level = "none" | "light" | "full";
let known: Level | null = null;

function open(options?: WebGLContextAttributes): boolean {
  const context = document.createElement("canvas").getContext("webgl2", options) as WebGL2RenderingContext | null;
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
}

/** « light »: the browser draws the relief without a graphics card, at a lower resolution. */
export function glLevel(): Level {
  if (known === null) {
    try {
      known = open({ failIfMajorPerformanceCaveat: true }) ? "full" : open() ? "light" : "none";
    } catch {
      known = "none";
    }
  }
  return known;
}

export function hasGl(): boolean {
  return glLevel() !== "none";
}
