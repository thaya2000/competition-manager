import { describe, expect, it } from "vitest";
import { escapeHtml, fileStem, formatSerial, ordinal, ordinalEn, ordinalTa, parseRunLabel, renderTemplate } from "./certificates";

describe("renderTemplate", () => {
  const ctx = {
    participant: { fullName: "Anna <b>&\"'", indexNumber: "26-JR-0042" },
    place: 1,
    edition: { year: 2026 },
    signatures: "<div>Sig</div>",
    empty: null,
  };

  it("substitutes nested placeholders and escapes", () => {
    expect(renderTemplate("<h1>{{participant.fullName}}</h1> {{ place }} {{edition.year}}", ctx)).toBe(
      "<h1>Anna &lt;b&gt;&amp;&quot;&#39;</h1> 1 2026",
    );
  });
  it("unknown, null and object values render empty", () => {
    expect(renderTemplate("[{{nope}}][{{empty}}][{{participant}}][{{a.b.c}}]", ctx)).toBe("[][][][]");
  });
  it("does not expose prototype properties", () => {
    expect(renderTemplate("{{constructor}}{{__proto__}}{{participant.toString}}", ctx)).toBe("");
  });
  it("rawKeys opt out of escaping only for listed paths", () => {
    expect(renderTemplate("{{signatures}}|{{participant.fullName}}", ctx, { rawKeys: ["signatures"] })).toBe(
      "<div>Sig</div>|Anna &lt;b&gt;&amp;&quot;&#39;",
    );
    expect(renderTemplate("{{signatures}}", ctx)).toBe("&lt;div&gt;Sig&lt;/div&gt;");
  });
  it("does not evaluate values containing placeholders", () => {
    expect(renderTemplate("{{x}}", { x: "{{y}}", y: "boom" })).toBe("{{y}}");
  });
  it("leaves malformed placeholders alone", () => {
    expect(renderTemplate("{{ 1bad }} {{a b}}", {})).toBe("{{ 1bad }} {{a b}}");
  });
});

describe("escapeHtml", () => {
  it("escapes", () => expect(escapeHtml("<&>")).toBe("&lt;&amp;&gt;"));
});

describe("ordinals", () => {
  it("English", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinalEn)).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th",
    ]);
  });
  it("Tamil", () => {
    expect(ordinalTa(1)).toBe("முதலாம்");
    expect(ordinalTa(2)).toBe("இரண்டாம்");
    expect(ordinalTa(3)).toBe("மூன்றாம்");
    expect(ordinalTa(15)).toBe("15ஆம்");
  });
  it("dispatches by locale", () => {
    expect(ordinal(1, "en")).toBe("1st");
    expect(ordinal(1, "ta")).toBe("முதலாம்");
  });
});

describe("formatSerial", () => {
  it("pads", () => {
    expect(formatSerial("CERT", 2026, 7)).toBe("CERT-2026-00007");
    expect(formatSerial("", 2026, 123, 3)).toBe("2026-123");
  });
});


describe("run labels", () => {
  it("parses part/parts suffixes", () => {
    expect(parseRunLabel("Winners (2/5)")).toEqual({ base: "Winners", part: 2, parts: 5 });
    expect(parseRunLabel("(1/2)")).toEqual({ base: "", part: 1, parts: 2 });
    expect(parseRunLabel("Winners")).toBeNull();
    expect(parseRunLabel("Winners (1/1)")).toBeNull();
    expect(parseRunLabel(null)).toBeNull();
  });
  it("makes safe file stems", () => {
    expect(fileStem("Grade 1 / Winners (1/2)")).toBe("Grade-1-Winners-1-2");
    expect(fileStem("   ")).toBe("certificates");
  });
});
