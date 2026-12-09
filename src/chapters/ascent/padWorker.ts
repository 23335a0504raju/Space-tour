/**
 * Paints the launch pad's maps (padMaps.ts) off the main thread: each request is one map, answered
 * with an ImageBitmap (transferred, no copy).
 */
import { paintPadMap } from './padMaps.ts';
import type { PadMapName } from './padMaps.ts';

export interface PadRequest {
  readonly id: number;
  readonly name: PadMapName;
  readonly size: number;
}
export type PadReply =
  | { readonly id: number; readonly image: ImageBitmap }
  | { readonly id: number; readonly error: string };

interface WorkerScope {
  onmessage: ((e: MessageEvent<PadRequest>) => void) | null;
  postMessage(message: PadReply, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;

scope.onmessage = (e) => {
  const { id, name, size } = e.data;
  try {
    const canvas = new OffscreenCanvas(size, size);
    // software raster: no GPU pipelines to compile for a one-off picture
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) throw new Error('no 2D context');
    paintPadMap(name, g, size);
    const image = canvas.transferToImageBitmap();
    scope.postMessage({ id, image }, [image]);
  } catch (err) {
    scope.postMessage({ id, error: String(err) });
  }
};
