/// <reference lib="webworker" />
/**
 * Tree generation worker. Computes skeleton, clumps, branch & leaf buffers off the main thread and
 * transfers every TypedArray buffer back zero-copy. Stale requests are discarded by request id.
 */
import { generateTreeData, collectTransferables, type TreeParams, type GenerateOptions } from '@botanical-tree/core';

type BuildRequest = {
  type: 'build'; id: number; params: TreeParams; seed: number; species: string; barkKind: string;
  opts?: Pick<GenerateOptions, 'branchDetail' | 'leafStride' | 'leafScale'>;
};
type BarkRequest = { type: 'barkHeight'; kind: string; height: Float32Array; size: number };
type Req = BuildRequest | BarkRequest;

const barkHeights = new Map<string, { height: Float32Array; size: number }>();

self.onmessage = (e: MessageEvent<Req>) => {
  const msg = e.data;
  if (msg.type === 'barkHeight') {
    barkHeights.set(msg.kind, { height: msg.height, size: msg.size });
    return;
  }
  if (msg.type === 'build') {
    try {
      const bark = barkHeights.get(msg.barkKind) ?? null;
      const data = generateTreeData(msg.params, msg.seed, {
        species: msg.species, barkKind: msg.barkKind as any, barkHeight: bark, ...(msg.opts || {})
      });
      const transfer = collectTransferables(data);
      (self as any).postMessage({ type: 'built', id: msg.id, data }, transfer);
    } catch (err: any) {
      (self as any).postMessage({ type: 'error', id: msg.id, message: String(err?.stack || err) });
    }
  }
};
