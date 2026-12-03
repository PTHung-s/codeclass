CREATE TABLE "student_report_feedback" (
    "student_id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "period_key" TEXT NOT NULL,
    "draft" TEXT NOT NULL,
    "published" TEXT,
    "published_at" DATETIME,
    "updated_at" DATETIME NOT NULL,
    "updated_by_id" TEXT,
    "published_by_id" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY ("student_id", "period", "period_key"),
    CONSTRAINT "student_report_feedback_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "student_report_feedback_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "student_report_feedback_published_by_id_fkey" FOREIGN KEY ("published_by_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "student_report_feedback_period_period_key_idx" ON "student_report_feedback"("period", "period_key");
