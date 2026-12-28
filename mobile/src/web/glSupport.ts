/** The relief map (WebGL) exists in the browser only: the phone app keeps its own map. */
export function glLevel(): "none" | "light" | "full" {
  return "none";
}

export function hasGl(): boolean {
  return false;
}
