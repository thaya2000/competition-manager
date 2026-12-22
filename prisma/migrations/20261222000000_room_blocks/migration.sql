-- Times when a room cannot be used (lunch, maintenance). Read by the timetable.
CREATE TABLE IF NOT EXISTS "RoomBlock" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    CONSTRAINT "RoomBlock_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RoomBlock_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RoomBlock_roomId_idx" ON "RoomBlock"("roomId");
