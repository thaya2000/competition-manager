/** A picture placed on a square frame. All values are fractions of the frame's side. */
export type Placement = { x: number; y: number; zoom: number };
export type Size = { w: number; h: number };

export const MAX_ZOOM = 4;

/** Zoom 1 just fills the frame; the smallest zoom shows the whole picture. */
export const minZoom = ({ w, h }: Size) => Math.min(w, h) / Math.max(w, h);

/** The drawn width and height of the picture at a zoom. */
export function drawn({ w, h }: Size, zoom: number): Size {
  const k = zoom / Math.min(w, h);
  return { w: w * k, h: h * k };
}

const between = (v: number, a: number, b: number) => Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b));

/** Keeps the frame covered, or a smaller picture inside the frame. */
export function clamp(size: Size, p: Placement): Placement {
  const zoom = between(p.zoom, minZoom(size), MAX_ZOOM);
  const d = drawn(size, zoom);
  return { zoom, x: between(p.x, 0, 1 - d.w), y: between(p.y, 0, 1 - d.h) };
}

/** Fills the frame, centred across and from the top (heads are at the top). */
export const initial = (size: Size): Placement => clamp(size, { zoom: 1, x: (1 - drawn(size, 1).w) / 2, y: 0 });

/** Zooms while the middle of the frame stays on the same spot of the picture. */
export function zoomTo(size: Size, p: Placement, zoom: number): Placement {
  const k = between(zoom, minZoom(size), MAX_ZOOM) / p.zoom;
  return clamp(size, { zoom: p.zoom * k, x: 0.5 - (0.5 - p.x) * k, y: 0.5 - (0.5 - p.y) * k });
}
