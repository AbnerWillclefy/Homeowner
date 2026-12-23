import { describe, expect, it } from "vitest";
import { leaveWording } from "./leaveWording";

describe("leaveWording", () => {
  it("names the one other Resident", () => {
    expect(leaveWording([{ name: "Ana" }])).toEqual({ key: "home.leave.undoneNamed", params: { name: "Ana" } });
  });

  it("names nobody with two or more others, or while the list is unknown, and does not call you the last", () => {
    expect(leaveWording([{ name: "Ana" }, { name: "Bia" }])).toEqual({ key: "home.leave.undone" });
    expect(leaveWording(null)).toEqual({ key: "home.leave.undone" });
  });

  it("says nobody can invite you back when you are the last Resident", () => {
    expect(leaveWording([])).toEqual({ key: "home.leave.undoneLast" });
  });
});
