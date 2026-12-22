import { db } from "@/lib/db";

export async function getVerification(code: string) {
  return db.certificate.findUnique({
    where: { verifyCode: code },
    select: {
      serial: true,
      kind: true,
      place: true,
      entry: {
        select: {
          person: { select: { firstName: true, lastName: true, firstNameTa: true, lastNameTa: true } },
          ageCategory: { select: { name: true, nameTa: true } },
          edition: { select: { year: true, name: true, nameTa: true } },
        },
      },
      participation: { select: { competition: { select: { name: true, nameTa: true } } } },
    },
  });
}
