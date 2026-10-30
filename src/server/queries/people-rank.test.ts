import { describe, expect, it } from "vitest";
import { parseQuery, scorePerson, type RankablePerson } from "./people-rank";

const person = (o: Partial<RankablePerson> = {}): RankablePerson => ({
  personCode: "P-00042",
  firstNameNorm: "anbu",
  lastNameNorm: "selvam",
  dateOfBirth: "2016-04-09",
  phone: "077 123 4567",
  guardianPhone: null,
  ...o,
});

describe("parseQuery", () => {
  it("recognises codes and dates", () => {
    expect(parseQuery("p42").code).toBe("P-00042");
    expect(parseQuery("P-00042").code).toBe("P-00042");
    expect(parseQuery("9/4/2016").dob).toBe("2016-04-09");
    expect(parseQuery("2016-04-09").dob).toBe("2016-04-09");
    expect(parseQuery("31/02/2016").dob).toBeNull();
  });
});

describe("scorePerson", () => {
  it("ranks exact code above name matches", () => {
    expect(scorePerson(parseQuery("P-00042"), person())).toBeGreaterThan(scorePerson(parseQuery("anbu"), person()));
  });
  it("ranks full name above partial", () => {
    const full = scorePerson(parseQuery("anbu selvam"), person());
    const part = scorePerson(parseQuery("anb"), person());
    expect(full).toBeGreaterThan(part);
    expect(part).toBeGreaterThan(0);
  });
  it("matches phone suffix and date of birth", () => {
    expect(scorePerson(parseQuery("4567"), person())).toBe(300);
    expect(scorePerson(parseQuery("09/04/2016"), person())).toBe(400);
  });
  it("gives no name score when a word does not match", () => {
    expect(scorePerson(parseQuery("anbu zzz"), person())).toBe(0);
  });
});
