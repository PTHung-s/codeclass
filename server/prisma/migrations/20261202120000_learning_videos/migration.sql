-- CreateTable
CREATE TABLE "LearningVideo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "youtubeId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "topic" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "allStudents" BOOLEAN NOT NULL DEFAULT true,
    "ownerId" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LearningVideo_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LearningVideoCollection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LearningVideoCollection_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LearningVideoItem" (
    "collectionId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    PRIMARY KEY ("collectionId", "videoId"),
    CONSTRAINT "LearningVideoItem_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "LearningVideoCollection" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LearningVideoItem_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "LearningVideo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LearningVideoProgress" (
    "videoId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "youtubeId" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("videoId", "userId"),
    CONSTRAINT "LearningVideoProgress_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "LearningVideo" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LearningVideoProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "_CourseToLearningVideo" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_CourseToLearningVideo_A_fkey" FOREIGN KEY ("A") REFERENCES "courses" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_CourseToLearningVideo_B_fkey" FOREIGN KEY ("B") REFERENCES "LearningVideo" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "_LearningVideoToSessionLesson" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_LearningVideoToSessionLesson_A_fkey" FOREIGN KEY ("A") REFERENCES "LearningVideo" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_LearningVideoToSessionLesson_B_fkey" FOREIGN KEY ("B") REFERENCES "session_lessons" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "LearningVideo_status_topic_idx" ON "LearningVideo"("status", "topic");

-- CreateIndex
CREATE INDEX "LearningVideo_ownerId_idx" ON "LearningVideo"("ownerId");

-- CreateIndex
CREATE INDEX "LearningVideoCollection_ownerId_idx" ON "LearningVideoCollection"("ownerId");

-- CreateIndex
CREATE INDEX "LearningVideoItem_videoId_idx" ON "LearningVideoItem"("videoId");

-- CreateIndex
CREATE INDEX "LearningVideoProgress_userId_updatedAt_idx" ON "LearningVideoProgress"("userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "_CourseToLearningVideo_AB_unique" ON "_CourseToLearningVideo"("A", "B");

-- CreateIndex
CREATE INDEX "_CourseToLearningVideo_B_index" ON "_CourseToLearningVideo"("B");

-- CreateIndex
CREATE UNIQUE INDEX "_LearningVideoToSessionLesson_AB_unique" ON "_LearningVideoToSessionLesson"("A", "B");

-- CreateIndex
CREATE INDEX "_LearningVideoToSessionLesson_B_index" ON "_LearningVideoToSessionLesson"("B");

