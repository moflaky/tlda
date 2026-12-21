import { describe, expect, it } from "vitest";
import { remoteCountry } from "../src/country";

describe("remoteCountry (R7)", () => {
  describe("ticket cases", () => {
    it.each([
      ["Remote - US", "us"],
      ["Remote (Canada)", "other"],
      ["Remote", "unstated"],
      ["Remote - TX", "us"],
      ["Remote - NYC or London", "us"],
      ["Remote - Americas", "unstated"],
      ["Remote - Germany", "other"],
    ] as const)("%s -> %s", (location, expected) => {
      expect(remoteCountry(location)).toBe(expected);
    });
  });

  describe("several locations", () => {
    it("is us when one listed location is in the US", () => {
      expect(remoteCountry("Remote - Canada; Remote - US")).toBe("us");
      expect(remoteCountry("Toronto | Austin, TX")).toBe("us");
    });

    it("is other when no listed location is in the US and one is elsewhere", () => {
      expect(remoteCountry("Remote - Canada; Remote - Germany")).toBe("other");
      expect(remoteCountry("Remote - Americas; Remote - Germany")).toBe("other");
    });

    it("is unstated when none of the locations places it", () => {
      expect(remoteCountry("Remote - Americas; Remote")).toBe("unstated");
    });
  });

  describe("US state names", () => {
    it.each([
      ["Remote - Texas", "us"],
      ["Austin, Texas", "us"],
      ["Remote - New York", "us"],
      ["New Mexico", "us"],
      ["Remote - Puerto Rico", "us"],
      ["Remote - Washington", "us"],
      ["Remote - Georgia", "us"],
      ["Remote - Indiana", "us"],
      ["Remote - Ohio", "us"],
    ] as const)("%s -> %s", (location, expected) => {
      expect(remoteCountry(location)).toBe(expected);
    });
  });

  describe("US state codes", () => {
    it.each([
      ["San Francisco, CA", "us"],
      ["Remote - NY", "us"],
      ["Remote, CA", "us"],
      ["Paris, TX", "us"],
      ["Remote - DC", "us"],
      ["Remote - Washington, DC", "us"],
      ["REMOTE - TX", "us"],
      ["Portland, OR", "us"],
      ["Boise, ID", "us"],
      ["Honolulu, HI", "us"],
    ] as const)("%s -> %s", (location, expected) => {
      expect(remoteCountry(location)).toBe(expected);
    });

    it("does not read ambiguous codes that are English words", () => {
      expect(remoteCountry("Remote OR London")).toBe("other");
      expect(remoteCountry("Remote - IN")).toBe("unstated");
      expect(remoteCountry("Remote - ME")).toBe("unstated");
    });

    it("does not read a code inside a longer word", () => {
      expect(remoteCountry("CANADA")).toBe("other");
      expect(remoteCountry("Remote - CAIRO")).toBe("other");
    });

    it("does not read a lowercase code", () => {
      expect(remoteCountry("Remote - tx")).toBe("unstated");
    });

    it("does not read DE as Delaware, so a German code stays unstated", () => {
      expect(remoteCountry("Berlin, DE")).toBe("other");
      expect(remoteCountry("Remote, DE")).toBe("unstated");
    });
  });

  describe("United States spellings", () => {
    it.each([
      ["Remote - United States", "us"],
      ["Remote (U.S.)", "us"],
      ["Remote - USA only", "us"],
      ["US Remote", "us"],
      ["Hybrid - United States of America", "us"],
      ["Remote - NYC", "us"],
      ["Remote - Brooklyn", "us"],
      ["Remote - Bay Area", "us"],
      ["Remote - San Francisco", "us"],
    ] as const)("%s -> %s", (location, expected) => {
      expect(remoteCountry(location)).toBe(expected);
    });
  });

  describe("other countries and regions", () => {
    it.each([
      ["London, England", "other"],
      ["Toronto, ON", "other"],
      ["Remote - UK", "other"],
      ["Remote - U.K.", "other"],
      ["Remote - Mexico", "other"],
      ["Mexico City", "other"],
      ["Remote - Canada or Mexico", "other"],
      ["Remote - EMEA", "other"],
      ["Remote - APAC", "other"],
      ["Remote - Europe", "other"],
      ["Remote - Latin America", "other"],
      ["Remote – São Paulo, Brazil", "other"],
      ["Tbilisi, Georgia", "other"],
    ] as const)("%s -> %s", (location, expected) => {
      expect(remoteCountry(location)).toBe(expected);
    });
  });

  describe("unstated", () => {
    it.each([
      ["", "unstated"],
      ["   ", "unstated"],
      ["Remote - Worldwide", "unstated"],
      ["Remote - North America", "unstated"],
      ["Remote - Anywhere", "unstated"],
      ["Remote - Remote", "unstated"],
    ] as const)("%j -> %s", (location, expected) => {
      expect(remoteCountry(location)).toBe(expected);
    });
  });
});
