const key = (x: number, y: number): string => `${x},${y}`;

const parseKey = (k: string): { x: number; y: number } => {
  const [x, y] = k.split(",").map(Number);
  return { x, y };
};

const dirs: [number, number][] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

/** One step toward the nearest dot (BFS). Returns null if no dot reachable. */
export function nextStepTowardNearestDot(
  walls: boolean[][],
  from: { x: number; y: number },
  dotKeys: Set<string>,
): { x: number; y: number } | null {
  if (dotKeys.size === 0) return null;

  const rows = walls.length;
  const cols = walls[0]?.length ?? 0;
  const startK = key(from.x, from.y);
  const queue: { x: number; y: number }[] = [{ x: from.x, y: from.y }];
  const parent = new Map<string, string | null>();
  parent.set(startK, null);

  let found: { x: number; y: number } | null = null;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const ck = key(cur.x, cur.y);
    if (dotKeys.has(ck)) {
      found = cur;
      break;
    }

    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (walls[ny][nx]) continue;
      const nk = key(nx, ny);
      if (parent.has(nk)) continue;
      parent.set(nk, ck);
      queue.push({ x: nx, y: ny });
    }
  }

  if (!found) return null;

  let v = found;
  while (true) {
    const pk = parent.get(key(v.x, v.y));
    if (pk === null || pk === undefined) return null;
    const p = parseKey(pk);
    if (p.x === from.x && p.y === from.y) {
      return v;
    }
    v = p;
  }
}
