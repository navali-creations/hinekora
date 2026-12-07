export interface NativePreviewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type NativePreviewResult = { ok: true } | { ok: false; error: string };
export type { CapturePreviewSource } from "~/types";
