import type { DrawingBlock, DrawingContainer, DrawingEdge } from '../types';

export type DrawingDeleteTarget =
  | { kind: 'block'; id: string }
  | { kind: 'container'; id: string }
  | { kind: 'edge'; id: string };

/** Remove a block/container/edge and reparent orphans (nested containers + blocks). */
export function applyDrawingDelete(
  state: {
    blocks: DrawingBlock[];
    containers?: DrawingContainer[];
    edges: DrawingEdge[];
  },
  target: DrawingDeleteTarget,
): {
  blocks: DrawingBlock[];
  containers: DrawingContainer[];
  edges: DrawingEdge[];
} {
  const containers = state.containers || [];
  if (target.kind === 'edge') {
    return {
      blocks: state.blocks,
      containers,
      edges: state.edges.filter(e => e.id !== target.id),
    };
  }
  if (target.kind === 'block') {
    return {
      blocks: state.blocks.filter(b => b.id !== target.id),
      containers,
      edges: state.edges.filter(e => e.from !== target.id && e.to !== target.id),
    };
  }
  // container: drop it, clear parentId on nested containers + child blocks, drop edges to it
  return {
    containers: containers
      .filter(c => c.id !== target.id)
      .map(c => (c.parentId === target.id ? { ...c, parentId: null } : c)),
    blocks: state.blocks.map(b => (b.parentId === target.id ? { ...b, parentId: null } : b)),
    edges: state.edges.filter(e => e.from !== target.id && e.to !== target.id),
  };
}
