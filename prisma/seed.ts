/* Idempotent seed. Run: pnpm db:seed
 *   SEED_MODE=production  -> only the admin user (no demo data)
 *   SEED_MODE=demo (default) -> admin + organizer + data-entry + 2025/2026 demo data
 */
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "@prisma/client";
import { certificateTemplates } from "./seed-templates";

try {
  process.loadEnvFile?.(".env");
} catch {
  /* .env optional */
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }),
});

// ───────────── deterministic helpers ─────────────

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20260101);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const norm = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const utcDate = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const pad = (n: number, w: number) => String(n).padStart(w, "0");

// ───────────── users ─────────────

async function seedUsers(demo: boolean) {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "admin@example.com").toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 10) {
    throw new Error("SEED_ADMIN_PASSWORD must be set and at least 10 characters.");
  }
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    create: {
      name: "Site Admin",
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 10),
      role: "ADMIN",
    },
    update: { passwordHash: await bcrypt.hash(adminPassword, 10), role: "ADMIN", active: true },
  });
  console.log(`admin: ${adminEmail} / ${adminPassword}`);

  if (demo) {
    const others = [
      { name: "Olivia Organizer", email: "organizer@example.com", role: "ORGANIZER" as const, pw: process.env.SEED_ORGANIZER_PASSWORD ?? "Organizer#2026!" },
      { name: "Dinesh Data-Entry", email: "dataentry@example.com", role: "DATA_ENTRY" as const, pw: process.env.SEED_DATAENTRY_PASSWORD ?? "DataEntry#2026!" },
    ];
    for (const u of others) {
      await prisma.user.upsert({
        where: { email: u.email },
        create: { name: u.name, email: u.email, role: u.role, passwordHash: await bcrypt.hash(u.pw, 10), locale: u.role === "DATA_ENTRY" ? "ta" : "en" },
        update: {},
      });
      console.log(`${u.role.toLowerCase()}: ${u.email} / ${u.pw}`);
    }
  }
  return admin;
}

// ───────────── reference data ─────────────

const TA_FIRST_M: [string, string][] = [
  ["Arun", "அருண்"], ["Kavin", "கவின்"], ["Pranav", "பிரணவ்"], ["Thevan", "தேவன்"], ["Nirmal", "நிர்மல்"],
  ["Sathish", "சதீஷ்"], ["Kiruba", "கிருபா"], ["Dinesh", "தினேஷ்"], ["Ragul", "ராகுல்"], ["Vishnu", "விஷ்ணு"],
  ["Mathan", "மதன்"], ["Sutharsan", "சுதர்சன்"], ["Aathavan", "ஆதவன்"], ["Gokul", "கோகுல்"], ["Tharun", "தருண்"],
];
const TA_FIRST_F: [string, string][] = [
  ["Priya", "பிரியா"], ["Kavya", "காவ்யா"], ["Anjali", "அஞ்சலி"], ["Thanuja", "தனுஜா"], ["Nilani", "நிலானி"],
  ["Mathumitha", "மதுமிதா"], ["Yazhini", "யாழினி"], ["Abirami", "அபிராமி"], ["Sinthuja", "சிந்துஜா"], ["Harini", "ஹரிணி"],
  ["Lakshana", "லக்ஷணா"], ["Thamilini", "தமிழினி"], ["Vaishnavi", "வைஷ்ணவி"], ["Janani", "ஜனனி"], ["Keerthana", "கீர்த்தனா"],
];
const TA_LAST: [string, string][] = [
  ["Selvarajah", "செல்வராஜா"], ["Sivakumar", "சிவகுமார்"], ["Thangarajah", "தங்கராஜா"], ["Rajendran", "ராஜேந்திரன்"],
  ["Balasingham", "பாலசிங்கம்"], ["Kandasamy", "கந்தசாமி"], ["Vigneswaran", "விக்னேஸ்வரன்"], ["Pathmanathan", "பத்மநாதன்"],
  ["Navaratnam", "நவரத்தினம்"], ["Ganeshan", "கணேசன்"], ["Krishnan", "கிருஷ்ணன்"], ["Mahendran", "மகேந்திரன்"],
  ["Subramaniam", "சுப்பிரமணியம்"], ["Thiyagarajah", "தியாகராஜா"], ["Murugesu", "முருகேசு"], ["Sritharan", "ஸ்ரீதரன்"],
  ["Kanagaratnam", "கனகரத்தினம்"], ["Yogarajah", "யோகராஜா"], ["Sellathurai", "செல்லத்துரை"], ["Nadarajah", "நடராஜா"],
];
const EN_FIRST = ["Michael", "Daniel", "Joshua", "Ethan", "Nathan", "Samuel", "Emma", "Sophia", "Olivia", "Grace", "Hannah", "Rachel", "Isaac", "Aaron", "Jonathan", "Abigail", "Esther", "Naomi", "Joel", "Caleb"];
const EN_LAST = ["Fernando", "Perera", "De Silva", "Jayasuriya", "Fonseka", "Mendis", "Rodrigo", "Gomez", "Pereira", "Anthony", "Joseph", "Emmanuel", "Thomas", "Nathaniel", "Francis", "Peiris", "Wickramasinghe", "Raymond", "Stephen", "Vaz"];
const SCHOOLS = [
  "Jaffna Hindu College", "Vembadi Girls' High School", "St. John's College, Jaffna", "Colombo Hindu College",
  "Hartley College, Point Pedro", "Chundikuli Girls' College", "Royal College, Colombo", "Ladies' College, Colombo",
  "Bishop's College, Colombo", "St. Thomas' College, Mt. Lavinia", "Trinity College, Kandy", "Vincent Girls' High School, Batticaloa",
];
const STREETS = ["Temple Road", "Hospital Road", "Station Road", "Main Street", "Beach Road", "Church Lane", "KKS Road", "Galle Road"];
const TOWNS = ["Jaffna", "Colombo 06", "Batticaloa", "Kilinochchi", "Vavuniya", "Trincomalee", "Nallur", "Kandy"];

const CATEGORIES = [
  { code: "U10", name: "Under 10", nameTa: "கீழ்ப்பிரிவு", description: "Age 9 and under on 1 January" },
  { code: "JR", name: "Junior", nameTa: "இளநிலை", description: "Age 10 to 14 on 1 January" },
  { code: "SR", name: "Senior", nameTa: "மூத்தோர்", description: "Age 15 to 18 on 1 January" },
];
const categoryFor = (year: number, birthYear: number) => {
  const age = year - birthYear;
  return age <= 9 ? "U10" : age <= 14 ? "JR" : "SR";
};

const SCHEMES: Record<string, { name: string; nameTa: string; criteria: [string, string, number][] }> = {
  SPEECH: { name: "Speech scheme", nameTa: "பேச்சுப் புள்ளியிடல்", criteria: [["Content", "உள்ளடக்கம்", 40], ["Delivery", "வழங்கல்", 30], ["Language", "மொழி", 20], ["Time management", "நேர முகாமை", 10]] },
  ESSAY: { name: "Essay scheme", nameTa: "கட்டுரைப் புள்ளியிடல்", criteria: [["Content", "உள்ளடக்கம்", 40], ["Structure", "கட்டமைப்பு", 25], ["Language", "மொழி", 25], ["Neatness", "நேர்த்தி", 10]] },
  RECITATION: { name: "Recitation scheme", nameTa: "ஒப்புவித்தல் புள்ளியிடல்", criteria: [["Memory", "மனனம்", 30], ["Pronunciation", "உச்சரிப்பு", 30], ["Expression", "உணர்ச்சி வெளிப்பாடு", 30], ["Presentation", "அளிக்கை", 10]] },
  DEBATE: { name: "Debate scheme", nameTa: "விவாதப் புள்ளியிடல்", criteria: [["Argument", "வாதம்", 35], ["Rebuttal", "மறுப்பு", 25], ["Delivery", "வழங்கல்", 20], ["Language", "மொழி", 20]] },
};
const COMPETITIONS: { code: string; name: string; nameTa: string; cats: string[] }[] = [
  { code: "SPEECH", name: "Speech", nameTa: "பேச்சு", cats: ["U10", "JR", "SR"] },
  { code: "ESSAY", name: "Essay", nameTa: "கட்டுரை", cats: ["U10", "JR", "SR"] },
  { code: "RECITATION", name: "Recitation", nameTa: "ஒப்புவித்தல்", cats: ["U10", "JR", "SR"] },
  { code: "DEBATE", name: "Debate", nameTa: "விவாதம்", cats: ["SR"] },
];
const ROOMS: [string, number][] = [["Hall A", 120], ["Hall B", 80], ...[1, 2, 3, 4, 5, 6].map((n): [string, number] => [`Room ${n}`, 30])];
const JUDGES: [string, string, string][] = [
  ["Mr.", "Anton Selvanayagam", "0771000001"], ["Dr.", "Kamala Rajaratnam", "0771000002"], ["Mrs.", "Shanthi Pathmanathan", "0771000003"],
  ["Prof.", "V. Maheswaran", "0771000004"], ["Ms.", "Roshini Fernando", "0771000005"], ["Mr.", "T. Sivakaran", "0771000006"],
  ["Rev.", "Joseph Emmanuel", "0771000007"], ["Mrs.", "Nirmala Kanagasabai", "0771000008"], ["Dr.", "Ahilan Thambirajah", "0771000009"],
  ["Mr.", "Suresh Kumarasamy", "0771000010"], ["Ms.", "Dilani Perera", "0771000011"], ["Mrs.", "Yamuna Vigneswaran", "0771000012"],
];

// ───────────── demo data ─────────────

type P = {
  id: string; personCode: string; firstName: string; lastName: string; firstNameTa: string | null; lastNameTa: string | null;
  dob: Date; birthYear: number; school: string; years: (2025 | 2026)[];
};

function makePeople(): P[] {
  const people: P[] = [];
  const total = 400;
  for (let i = 1; i <= total; i++) {
    const tamil = rnd() < 0.65;
    const female = rnd() < 0.5;
    let firstName: string, lastName: string, firstNameTa: string | null = null, lastNameTa: string | null = null;
    if (tamil) {
      const f = pick(female ? TA_FIRST_F : TA_FIRST_M);
      const l = pick(TA_LAST);
      [firstName, firstNameTa] = f;
      [lastName, lastNameTa] = l;
    } else {
      firstName = pick(EN_FIRST);
      lastName = pick(EN_LAST);
    }
    const r = rnd();
    const birthYear = r < 0.15 ? int(2017, 2019) : r < 0.7 ? int(2012, 2016) : int(2008, 2011);
    const years: (2025 | 2026)[] = i <= 240 ? [2025, 2026] : i <= 320 ? [2025] : [2026];
    people.push({
      id: randomUUID(), personCode: `P-${pad(i, 5)}`, firstName, lastName, firstNameTa, lastNameTa,
      dob: utcDate(birthYear, int(1, 12), int(1, 28)), birthYear, school: pick(SCHOOLS), years,
    });
  }
  // Deliberate near-duplicate: person 401 is "Kavin Selvarajah" with a typo, same DOB as person #1-ish.
  const base = people.find((p) => p.years.includes(2025) && p.years.length === 1)!;
  const dupId = people.length + 1;
  people.push({
    ...base, id: randomUUID(), personCode: `P-${pad(dupId, 5)}`,
    firstName: base.firstName + "n", firstNameTa: base.firstNameTa, // e.g. Kavin -> Kavinn
    years: [2026],
  });
  return people;
}

async function seedDemo(adminId: string) {
  if (await prisma.edition.findUnique({ where: { year: 2025 } })) {
    console.log("Demo data already present (edition 2025 exists) - skipping demo seed.");
    return;
  }
  const people = makePeople();
  const dup = people[people.length - 1];
  const dupBase = people.find((p) => p.firstName + "n" === dup.firstName && p.dob.getTime() === dup.dob.getTime() && p.id !== dup.id)!;

  await prisma.person.createMany({
    data: people.map((p, i) => ({
      id: p.id, personCode: p.personCode, firstName: p.firstName, lastName: p.lastName, firstNameTa: p.firstNameTa,
      lastNameTa: p.lastNameTa, dateOfBirth: p.dob,
      phone: rnd() < 0.8 ? `07${int(1, 8)}${pad(int(0, 9999999), 7)}` : null,
      address: rnd() < 0.7 ? `${int(1, 250)}, ${pick(STREETS)}, ${pick(TOWNS)}` : null,
      guardianName: `${rnd() < 0.5 ? "Mr." : "Mrs."} ${p.lastName}`,
      notes: p.id === dup.id ? `Seed: deliberate near-duplicate of ${dupBase.personCode}` : null,
      firstNameNorm: norm(p.firstName), lastNameNorm: norm(p.lastName),
      createdAt: new Date(Date.UTC(2025, 7, 1, 0, 0, i)),
    })),
  });
  console.log(`people: ${people.length} (near-duplicate pair: ${dupBase.personCode} / ${dup.personCode})`);

  const stats: string[] = [];
  const schoolOf = (p: P, year: number) => (year === 2026 && p.years.length === 2 && rnd() < 0.2 ? pick(SCHOOLS) : p.school);

  for (const year of [2025, 2026] as const) {
    const archived = year === 2025;
    const edition = await prisma.edition.create({
      data: {
        year, name: `Annual Competitions ${year}`, nameTa: `ஆண்டுப் போட்டிகள் ${year}`,
        status: archived ? "ARCHIVED" : "REGISTRATION",
        startDate: utcDate(year, 9, 20), endDate: utcDate(year, 9, 21),
        venue: "Tamil Cultural Hall, Jaffna", indexPattern: "{YY}-{CAT}-{SEQ:4}", sequenceScope: "CATEGORY",
        formatThreshold: 25, publicResultsEnabled: archived,
      },
    });
    const cats: Record<string, string> = {};
    for (const [i, c] of CATEGORIES.entries()) {
      cats[c.code] = (await prisma.ageCategory.create({ data: { editionId: edition.id, sortOrder: i, ...c } })).id;
    }
    const schemes: Record<string, string> = {};
    for (const [code, s] of Object.entries(SCHEMES)) {
      schemes[code] = (
        await prisma.markingScheme.create({
          data: {
            editionId: edition.id, name: `${s.name} ${year}`, nameTa: `${s.nameTa} ${year}`,
            criteria: { create: s.criteria.map(([name, nameTa, maxMarks], k) => ({ name, nameTa, maxMarks, step: 0.5, sortOrder: k })) },
          },
        })
      ).id;
    }
    const comps: { id: string; catCode: string; code: string; winnerPlaces: number }[] = [];
    for (const cat of CATEGORIES) {
      for (const [k, c] of COMPETITIONS.filter((x) => x.cats.includes(cat.code)).entries()) {
        const row = await prisma.competition.create({
          data: {
            ageCategoryId: cats[cat.code], code: c.code, name: c.name, nameTa: c.nameTa, markingSchemeId: schemes[c.code],
            format: archived ? "SINGLE" : null, winnerPlaces: 3, defaultJudges: 3, sortOrder: k,
          },
        });
        comps.push({ id: row.id, catCode: cat.code, code: c.code, winnerPlaces: 3 });
      }
    }
    const rooms = [];
    for (const [name, capacity] of ROOMS) rooms.push(await prisma.room.create({ data: { editionId: edition.id, name, capacity, building: capacity >= 80 ? "Main Building" : "Annex" } }));
    const judges: Awaited<ReturnType<typeof prisma.judge.create>>[] = [];
    for (const [title, name, phone] of JUDGES) judges.push(await prisma.judge.create({ data: { editionId: edition.id, title, name, phone } }));

    // Certificate templates (4 defaults)
    await prisma.certificateTemplate.createMany({
      data: certificateTemplates.map((t) => ({ editionId: edition.id, kind: t.kind, locale: t.locale, name: t.name, html: t.html, css: t.css, isDefault: true })),
    });

    // Entries
    const yy = pad(year % 100, 2);
    const members = shuffle(people.filter((p) => p.years.includes(year)));
    const seqByCat: Record<string, number> = { U10: 0, JR: 0, SR: 0 };
    const entryRows: Prisma.EntryCreateManyInput[] = [];
    const entryMeta: { id: string; catCode: string; person: P }[] = [];
    for (const p of members) {
      const catCode = categoryFor(year, p.birthYear);
      const seq = ++seqByCat[catCode];
      const id = randomUUID();
      const age = year - p.birthYear;
      entryRows.push({
        id, editionId: edition.id, personId: p.id, ageCategoryId: cats[catCode], indexNumber: `${yy}-${catCode}-${pad(seq, 4)}`,
        indexSeq: seq, school: schoolOf(p, year), grade: `Grade ${Math.min(13, Math.max(1, age - 4))}`,
        source: rnd() < 0.3 ? "IMPORT" : "MANUAL", certificateLocale: p.firstNameTa && rnd() < 0.7 ? "ta" : "en", createdById: adminId,
        createdAt: new Date(Date.UTC(year, 7, 5 + int(0, 20), int(4, 12))),
      });
      entryMeta.push({ id, catCode, person: p });
    }
    await prisma.entry.createMany({ data: entryRows });
    await prisma.indexCounter.createMany({
      data: Object.entries(seqByCat).map(([code, n]) => ({ editionId: edition.id, scopeKey: code, nextValue: n + 1 })),
    });

    // Participations
    const compsIn = (catCode: string) => comps.filter((c) => c.catCode === catCode);
    const partRows: Prisma.ParticipationCreateManyInput[] = [];
    const partInfo: { id: string; compId: string }[] = [];
    const jrSpeech = comps.find((c) => c.catCode === "JR" && c.code === "SPEECH")!;
    let jrIndex = 0;
    for (const e of entryMeta) {
      const options = compsIn(e.catCode);
      const chosen = new Set<string>();
      if (!archived && e.catCode === "JR" && jrIndex++ < 100) chosen.add(jrSpeech.id);
      else chosen.add(pick(options.filter((c) => archived || c.id !== jrSpeech.id)).id);
      if (rnd() < 0.3) chosen.add(pick(options.filter((c) => archived || c.id !== jrSpeech.id)).id);
      for (const compId of chosen) {
        const id = randomUUID();
        partRows.push({ id, entryId: e.id, competitionId: compId });
        partInfo.push({ id, compId });
      }
    }
    await prisma.participation.createMany({ data: partRows });
    const perComp = comps.map((c) => `${c.catCode}/${c.code}=${partInfo.filter((p) => p.compId === c.id).length}`);
    stats.push(`${year}: ${entryRows.length} entries, ${partRows.length} participations [${perComp.join(" ")}]`);

    if (!archived) continue;

    // ── 2025: rounds, marks, results, awards ──
    const criteriaByScheme: Record<string, { id: string; max: number }[]> = {};
    for (const [code, schemeId] of Object.entries(schemes)) {
      const cr = await prisma.criterion.findMany({ where: { schemeId }, orderBy: { sortOrder: "asc" } });
      criteriaByScheme[code] = cr.map((c) => ({ id: c.id, max: Number(c.maxMarks) }));
    }
    let judgeCursor = 0;
    for (const [ci, comp] of comps.entries()) {
      const parts = shuffle(partInfo.filter((p) => p.compId === comp.id));
      const round = await prisma.round.create({
        data: {
          competitionId: comp.id, stage: "SINGLE", label: "Round", sequence: 1, markSource: "PAPER",
          roomId: rooms[ci % rooms.length].id, scheduledAt: new Date(Date.UTC(2025, 8, 20 + (ci % 2), 4 + (ci % 4), 0)),
          status: "PUBLISHED", publishedAt: new Date(Date.UTC(2025, 8, 21, 12)), approvedById: adminId, approvedAt: new Date(Date.UTC(2025, 8, 21, 11)),
        },
      });
      const seats = parts.map((p, i) => ({
        id: randomUUID(), roundId: round.id, participationId: p.id, seatNumber: i + 1,
        attendance: rnd() < 0.05 ? ("ABSENT" as const) : ("PRESENT" as const), quality: 0.45 + rnd() * 0.5,
      }));
      await prisma.roundSeat.createMany({ data: seats.map(({ quality: _q, ...s }) => s) });

      const panel = [0, 1, 2].map((k) => judges[(judgeCursor + k) % judges.length]);
      judgeCursor += 3;
      await prisma.judgeAssignment.createMany({ data: panel.map((j, k) => ({ judgeId: j.id, roundId: round.id, slot: k + 1 })) });

      const criteria = criteriaByScheme[comp.code];
      const totals = new Map<string, number[]>();
      const markRows: Prisma.MarkCreateManyInput[] = [];
      for (const j of panel) {
        const sheet = await prisma.markSheet.create({
          data: { roundId: round.id, judgeId: j.id, status: "SUBMITTED", source: "PAPER", submittedAt: new Date(Date.UTC(2025, 8, 20, 10)), submittedByUserId: adminId },
        });
        for (const s of seats) {
          if (s.attendance === "ABSENT") continue;
          let total = 0;
          for (const c of criteria) {
            const raw = c.max * Math.min(1, Math.max(0.2, s.quality + (rnd() - 0.5) * 0.15));
            const value = Math.round(raw * 2) / 2;
            total += value;
            markRows.push({ sheetId: sheet.id, seatId: s.id, criterionId: c.id, value });
          }
          totals.set(s.id, [...(totals.get(s.id) ?? []), total]);
        }
      }
      await prisma.mark.createMany({ data: markRows });
      const results = seats.filter((s) => s.attendance === "PRESENT").map((s) => {
        const t = totals.get(s.id)!;
        return { s, average: Math.round((t.reduce((a, b) => a + b, 0) / t.length) * 10000) / 10000, judgeCount: t.length };
      });
      const withRank = results.map((r) => ({ ...r, rank: 1 + results.filter((o) => o.average > r.average).length }));
      await prisma.roundResult.createMany({
        data: seats.map((s) => {
          const r = withRank.find((x) => x.s.id === s.id);
          return { seatId: s.id, judgeCount: r?.judgeCount ?? 0, average: r?.average ?? 0, rank: r?.rank ?? null };
        }),
      });
      await prisma.award.createMany({
        data: withRank.filter((r) => r.rank <= comp.winnerPlaces).map((r) => ({ participationId: r.s.participationId, place: r.rank, approvedById: adminId, approvedAt: new Date(Date.UTC(2025, 8, 21, 11)) })),
      });
    }
  }
  console.log(stats.join("\n"));
}

async function main() {
  const demo = (process.env.SEED_MODE ?? "demo").toLowerCase() !== "production";
  const admin = await seedUsers(demo);
  if (demo) await seedDemo(admin.id);
  else console.log("SEED_MODE=production: admin only.");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
