import { describe, expect, it } from "vitest";
import { hashOf, parseHash } from "./route";

describe("the address", () => {
  it("reads and writes each place", () => {
    for (const hash of ["#/", "#/new", "#/projects/ab12cd34ef56"]) expect(hashOf(parseHash(hash))).toBe(hash);
  });
  it("reads anything else as home", () => {
    expect(parseHash("")).toEqual({ name: "home" });
    expect(parseHash("#/projects/../x")).toEqual({ name: "home" });
  });
});
