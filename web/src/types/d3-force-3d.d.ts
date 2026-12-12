// Minimal typings for the one d3-force-3d export the graph view uses.
declare module "d3-force-3d" {
  export function forceCollide<N>(radius?: number | ((node: N) => number)): {
    radius(r: number | ((node: N) => number)): ReturnType<typeof forceCollide<N>>
    strength(s: number): ReturnType<typeof forceCollide<N>>
  }
}
