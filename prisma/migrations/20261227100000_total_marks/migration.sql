-- A judge's total typed on its own (no criterion), and one final mark per seat.
ALTER TABLE "Mark" ALTER COLUMN "criterionId" DROP NOT NULL;
CREATE UNIQUE INDEX "Mark_total_key" ON "Mark"("sheetId", "seatId") WHERE "criterionId" IS NULL;
ALTER TABLE "RoundSeat" ADD COLUMN "finalMark" DECIMAL(6,2);
