ALTER TABLE "users" ADD COLUMN "attendance_weekdays" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "attendance_sessions" ADD COLUMN "daily_roster" TEXT;
