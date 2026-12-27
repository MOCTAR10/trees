const ENOUGH = 1600;

/** Smallest camera size whose long side still reads a number on a trunk; undefined keeps the camera's own. */
export function lightSize(sizes: string[]): string | undefined {
  return sizes
    .map((name) => {
      const found = /^(\d+)x(\d+)$/.exec(name);
      return { name, long: found ? Math.max(Number(found[1]), Number(found[2])) : 0 };
    })
    .filter((x) => x.long >= ENOUGH)
    .sort((a, b) => a.long - b.long)[0]?.name;
}
