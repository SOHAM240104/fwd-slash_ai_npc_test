/** Walls[y][x] === true means solid wall. Grid dimensions must be odd (>= 5). */
export function generateRandomMaze(cols: number, rows: number): boolean[][] {
  if (cols % 2 === 0 || rows % 2 === 0) {
    throw new Error("Maze dimensions must be odd");
  }
  const walls: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(true));

  const stack: [number, number][] = [];
  const startX = 1;
  const startY = 1;
  walls[startY][startX] = false;
  stack.push([startX, startY]);

  const dirs: [number, number][] = [
    [0, -2],
    [0, 2],
    [2, 0],
    [-2, 0],
  ];

  while (stack.length > 0) {
    const [x, y] = stack[stack.length - 1]!;
    const neighbors: [number, number][] = [];

    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx > 0 && nx < cols - 1 && ny > 0 && ny < rows - 1 && walls[ny][nx]) {
        neighbors.push([nx, ny]);
      }
    }

    if (neighbors.length > 0) {
      const pick = neighbors[Math.floor(Math.random() * neighbors.length)]!;
      const [nx, ny] = pick;
      walls[(y + ny) >> 1][(x + nx) >> 1] = false;
      walls[ny][nx] = false;
      stack.push([nx, ny]);
    } else {
      stack.pop();
    }
  }

  return walls;
}

export function findPathCells(walls: boolean[][]): { x: number; y: number }[] {
  const rows = walls.length;
  const cols = walls[0]?.length ?? 0;
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (!walls[y][x]) out.push({ x, y });
    }
  }
  return out;
}
