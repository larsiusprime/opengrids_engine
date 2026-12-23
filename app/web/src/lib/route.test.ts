import { describe, expect, it } from "vitest";
import { hashOf, parseHash } from "./route";

describe("the address", () => {
  it("reads and writes each place", () => {
    for (const hash of [
      "#/",
      "#/new",
      "#/projects/ab12cd34ef56",
      "#/projects/ab12cd34ef56/setup",
      "#/projects/ab12cd34ef56/setup/rows",
      "#/projects/ab12cd34ef56/parcel/single_family/0030",
      "#/projects/ab12cd34ef56/lists/f00d",
      "#/projects/ab12cd34ef56/lists/f00d/single_family/0030",
    ])
      expect(hashOf(parseHash(hash))).toBe(hash);
  });
  it("keeps a key's odd characters", () => {
    const route = {
      name: "project",
      id: "ab12",
      view: { kind: "parcel", group: "sf", key: "12-3 A/B" },
    } as const;
    expect(parseHash(hashOf(route))).toEqual(route);
  });
  it("reads anything else as home", () => {
    expect(parseHash("")).toEqual({ name: "home" });
    expect(parseHash("#/projects/../x")).toEqual({ name: "home" });
    expect(parseHash("#/projects/ab12/elsewhere")).toEqual({
      name: "project",
      id: "ab12",
      view: { kind: "home" },
    });
  });
});
