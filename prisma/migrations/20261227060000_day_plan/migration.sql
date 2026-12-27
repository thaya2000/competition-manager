-- Daily opening hours and breaks: {"start":"08:00","end":"17:00","breaks":[{"name","start","end"}]}
ALTER TABLE "Edition" ADD COLUMN "dayPlan" JSONB;
