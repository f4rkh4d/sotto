import { describe, it, expect } from "vitest";
import { openDb } from "../src/db.js";

describe("openDb", () => {
  it("creates users, keys, messages tables", () => {
    const db = openDb(":memory:");
    const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r: any) => r.name);
    expect(names).toEqual(expect.arrayContaining(["users", "keys", "messages"]));
  });
});
