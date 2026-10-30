import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sniffImage, svgIsInert, imageMatches } from "@/lib/storage/sniff";
import { can, type Action, type Role } from "@/lib/auth/permissions";

const SRC = path.resolve(__dirname, "../../src");
const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const read = (f: string) => fs.readFileSync(f, "utf8");

// Actions that are legitimately not role-gated: judge flows use the judge cookie; locale/edition/logout are per-session preferences.
const PUBLIC_ACTION_FILES = new Set(["judge.ts", "shell.ts"]);

describe("every Server Action file is guarded", () => {
  const files = fs.readdirSync(path.join(SRC, "server/actions")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  for (const f of files.filter((f) => !PUBLIC_ACTION_FILES.has(f))) {
    it(`${f}: each exported action calls requireCan`, () => {
      const src = read(path.join(SRC, "server/actions", f));
      const exported = [...src.matchAll(/export async function (\w+)[\s\S]*?(?=\nexport async function |\s*$)/g)];
      expect(exported.length).toBeGreaterThan(0);
      for (const m of exported) expect(m[0], `${f}:${m[1]} lacks requireCan`).toMatch(/requireCan\(/);
    });
  }
  it("judge actions check the judge session", () => {
    const src = read(path.join(SRC, "server/actions/judge.ts"));
    expect(src.match(/getJudgeSession\(\)/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("every route handler is guarded or intentionally public", () => {
  const PUBLIC_ROUTES = ["api/auth", "api/board", "judge/link"];
  const routes = walk(path.join(SRC, "app")).filter((f) => f.endsWith("route.ts"));
  for (const f of routes) {
    const rel = path.relative(path.join(SRC, "app"), f).split(path.sep).join("/");
    it(rel, () => {
      const src = read(f);
      if (PUBLIC_ROUTES.some((p) => rel.startsWith(p))) return;
      expect(src).toMatch(/requireCan\(|currentUser\(/);
    });
  }
  it("the public board API never selects scores", () => {
    expect(read(path.join(SRC, "server/queries/dashboard.ts"))).toMatch(/publishedResults\(edition\.id, \{ limit: 80, scores: false/);
  });
});

describe("audit log is append-only", () => {
  it("no code updates or deletes AuditLog rows", () => {
    const offenders = walk(SRC)
      .filter((f) => /\.tsx?$/.test(f))
      .filter((f) => /auditLog\.(update|updateMany|upsert|delete|deleteMany)\(/.test(read(f)));
    expect(offenders).toEqual([]);
  });
});

describe("no PII on public pages", () => {
  const PUBLIC_FILES = ["app/public/results/page.tsx", "app/verify/[code]/page.tsx", "app/api/board/route.ts", "components/dashboard/public-results.tsx", "components/dashboard/board-view.tsx"];
  for (const f of PUBLIC_FILES) {
    it(f, () => {
      const p = path.join(SRC, f);
      if (!fs.existsSync(p)) return;
      expect(read(p).replace(/^\s*(\/\/|\*).*$/gm, "")).not.toMatch(/dateOfBirth|\bdob\b|\bphone\b|\baddress\b|guardian/i);
    });
  }
});

describe("role matrix", () => {
  const expectAllowed: Record<Action, Role[]> = {
    "users.manage": ["ADMIN"],
    "setup.manage": ["ADMIN", "ORGANIZER"],
    "registration.write": ["ADMIN", "ORGANIZER", "DATA_ENTRY"],
    "planning.manage": ["ADMIN", "ORGANIZER"],
    "judges.manage": ["ADMIN", "ORGANIZER"],
    "marks.enter": ["ADMIN", "ORGANIZER", "DATA_ENTRY"],
    "marksheet.submit": ["ADMIN", "ORGANIZER", "DATA_ENTRY"],
    "marksheet.unlock": ["ADMIN"],
    "advancement.confirm": ["ADMIN", "ORGANIZER"],
    "winners.approve": ["ADMIN"],
    "certificates.manage": ["ADMIN", "ORGANIZER"],
    "audit.read": ["ADMIN", "ORGANIZER"],
    "dashboard.view": ["ADMIN", "ORGANIZER", "DATA_ENTRY"],
  };
  const roles: Role[] = ["ADMIN", "ORGANIZER", "DATA_ENTRY"];
  for (const [action, allowed] of Object.entries(expectAllowed) as [Action, Role[]][]) {
    for (const role of roles) {
      it(`${role} ${allowed.includes(role) ? "can" : "cannot"} ${action}`, () => {
        expect(can({ role }, action)).toBe(allowed.includes(role));
      });
    }
  }
  it("anonymous can do nothing", () => {
    for (const a of Object.keys(expectAllowed) as Action[]) expect(can(null, a)).toBe(false);
  });
  it("data entry is locked out of setup, planning, unlock and approval", () => {
    for (const a of ["setup.manage", "planning.manage", "marksheet.unlock", "winners.approve", "users.manage"] as Action[]) expect(can({ role: "DATA_ENTRY" }, a)).toBe(false);
  });
  it("organizer cannot unlock or approve", () => {
    expect(can({ role: "ORGANIZER" }, "marksheet.unlock")).toBe(false);
    expect(can({ role: "ORGANIZER" }, "winners.approve")).toBe(false);
  });
});

describe("upload sniffing", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  it("accepts a real PNG and rejects a spoofed MIME type", () => {
    expect(imageMatches(png, "image/png")).toBe(true);
    expect(imageMatches(Buffer.from("<html><script>alert(1)</script>"), "image/png")).toBe(false);
    expect(imageMatches(png, "image/jpeg")).toBe(false);
  });
  it("detects jpeg and webp", () => {
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe("image/jpeg");
    expect(sniffImage(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]))).toBe("image/webp");
  });
  it("rejects active SVG", () => {
    expect(svgIsInert('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>')).toBe(true);
    expect(svgIsInert("<svg><script>alert(1)</script></svg>")).toBe(false);
    expect(svgIsInert('<svg onload="x()"></svg>')).toBe(false);
    expect(imageMatches(Buffer.from('<svg onload="x()"></svg>'), "image/svg+xml")).toBe(false);
  });
});
