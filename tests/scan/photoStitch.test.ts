import { outputScale } from "../../src/scan/photoStitch";

describe("Paragon: how big the put-together receipt is", () => {
  it("as sharp as the photos were taken (no shrinking to a fixed width)", () => {
    // photos 3072 px wide matched at 240 px: 12.8 photo px per matching px; paper 120 x 300 of those
    expect(outputScale(12.8, 120, 300, 8_000_000)).toBeCloseTo(12.8, 5);
  });

  it("never wider than 2000 px", () => {
    expect(120 * outputScale(30, 120, 200, 8_000_000)).toBeCloseTo(2000, 0);
  });

  it("a very long receipt: brought down to fit the picture budget", () => {
    const s = outputScale(12.8, 120, 2000, 8_000_000);
    expect(120 * s * 2000 * s).toBeLessThanOrEqual(8_000_000 + 1);
  });
});
