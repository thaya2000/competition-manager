import { describe, expect, it } from "vitest";
import { MAX_ZOOM, clamp, drawn, initial, minZoom, zoomTo } from "./crop";

const tall = { w: 300, h: 400 };

describe("picture placement", () => {
  it("starts filling the frame from the top", () => {
    expect(initial(tall)).toEqual({ zoom: 1, x: 0, y: 0 });
  });

  it("never leaves a gap while the picture covers the frame", () => {
    const p = clamp(tall, { zoom: 1, x: 0.2, y: -1 });
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1 - 4 / 3);
  });

  it("zooms out only as far as the whole picture, which can then be moved inside", () => {
    const p = clamp(tall, { zoom: 0.1, x: 1, y: 0.5 });
    expect(p.zoom).toBe(minZoom(tall));
    expect(drawn(tall, p.zoom).h).toBeCloseTo(1);
    expect(p.x).toBeCloseTo(0.25);
    expect(p.y).toBeCloseTo(0);
  });

  it("limits zooming in and keeps the middle in place", () => {
    const square = { w: 100, h: 100 };
    expect(zoomTo(square, initial(square), 2)).toEqual({ zoom: 2, x: -0.5, y: -0.5 });
    expect(zoomTo(square, initial(square), 99).zoom).toBe(MAX_ZOOM);
  });
});
