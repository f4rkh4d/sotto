import { describe, it, expect, vi } from "vitest";
import { makeLongPressController } from "../src/lib/longpress.js";

describe("long-press controller", () => {
  it("fires after the delay", () => {
    vi.useFakeTimers();
    const cb = vi.fn();
    const c = makeLongPressController(cb, 450);
    c.start(); vi.advanceTimersByTime(450);
    expect(cb).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
  it("cancels on early end", () => {
    vi.useFakeTimers();
    const cb = vi.fn();
    const c = makeLongPressController(cb, 450);
    c.start(); vi.advanceTimersByTime(200); c.cancel(); vi.advanceTimersByTime(400);
    expect(cb).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
