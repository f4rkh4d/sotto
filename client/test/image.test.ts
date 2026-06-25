import { describe, it, expect } from "vitest";
import { scaledDimensions } from "../src/lib/image.js";

describe("scaledDimensions", () => {
  it("leaves small images untouched", () => {
    expect(scaledDimensions(800, 600, 1280)).toEqual({ w: 800, h: 600 });
  });
  it("scales the longest side down to the cap, preserving aspect", () => {
    expect(scaledDimensions(2560, 1440, 1280)).toEqual({ w: 1280, h: 720 });
    expect(scaledDimensions(1000, 4000, 1280)).toEqual({ w: 320, h: 1280 });
  });
  it("caps avatar size at 256", () => {
    expect(scaledDimensions(1000, 1000, 256)).toEqual({ w: 256, h: 256 });
  });
});
