import { describe, expect, it } from "vitest";
import { cityOfZone, defaultTimezone, timezoneOptions } from "./timezones";

const SUPPORTED = ["America/Sao_Paulo", "Europe/Lisbon", "Asia/Tokyo"];

describe("timezoneOptions", () => {
  const listed = ["Africa/Abidjan", "America/Bahia", "America/Sao_Paulo", "Asia/Tokyo", "Europe/Lisbon"];
  it.each([
    {
      current: "Europe/Lisbon",
      device: "Asia/Tokyo",
      expected: ["Europe/Lisbon", "Asia/Tokyo", "America/Sao_Paulo", "America/Bahia", "Africa/Abidjan"],
    },
    // The same zone twice, and both of them Brazilian.
    {
      current: "America/Bahia",
      device: "America/Bahia",
      expected: ["America/Bahia", "America/Sao_Paulo", "Africa/Abidjan", "Asia/Tokyo", "Europe/Lisbon"],
    },
    // A saved zone the browser does not list is kept; an unlisted device zone is not added.
    {
      current: "America/Buenos_Aires",
      device: "Mars/Olympus",
      expected: ["America/Buenos_Aires", "America/Sao_Paulo", "America/Bahia", "Africa/Abidjan", "Asia/Tokyo", "Europe/Lisbon"],
    },
    {
      current: undefined,
      device: undefined,
      expected: ["America/Sao_Paulo", "America/Bahia", "Africa/Abidjan", "Asia/Tokyo", "Europe/Lisbon"],
    },
  ])("lists the Home's $current, the device's $device and Brazil's zones first", ({ current, device, expected }) => {
    expect(timezoneOptions(listed, current, device)).toEqual(expected);
  });
});

describe("defaultTimezone", () => {
  it("is the browser's zone when it is in the list", () => {
    expect(defaultTimezone(SUPPORTED, "Europe/Lisbon")).toBe("Europe/Lisbon");
  });

  it("is the first zone when the browser's is missing from the list", () => {
    expect(defaultTimezone(SUPPORTED, "Mars/Olympus")).toBe("America/Sao_Paulo");
    expect(defaultTimezone(SUPPORTED, undefined)).toBe("America/Sao_Paulo");
  });

  it("is empty when there is nothing to choose from", () => {
    expect(defaultTimezone([], "Europe/Lisbon")).toBe("");
  });
});

describe("cityOfZone", () => {
  it("is the last segment with spaces for underscores", () => {
    expect(cityOfZone("America/Sao_Paulo")).toBe("São Paulo");
    expect(cityOfZone("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
    expect(cityOfZone("UTC")).toBe("UTC");
  });
});
