export const periodTabs = [["week", "Tuần"], ["month", "Tháng"], ["overall", "Tổng quan"]] as const;
export type Period = (typeof periodTabs)[number][0];
export type Student = { id: string; fullName: string; nickname: string | null };
export type Notes = { comment: string; nextSteps: string };
type Skill = { skillId: string; name: string; mastery: number };
type Published = { fields: Notes; author: string | null; at: string | null };

export interface Report {
  student: Student;
  period: { type: Period; key: string; startDay: string; endDay: string; previousAnchor: string | null; nextAnchor: string | null };
  metrics: {
    streak: number;
    attendance: { held: number; present: number; late: number; absent: number; excused: number; rate: number | null };
    assignments: { total: number; passed: number; lateCount: number; overdueCount: number; overdueTitles: string[] };
    practice: {
      problemsSolvedInPeriod: number; submissionsInPeriod: number; lessonsCompletedInPeriod: number;
      quizzesAttemptedInPeriod: number; quizzesPassedInPeriod: number;
      latestExam: { title: string; scoreText: string; studentScoreText: string } | null;
    };
    skills: { strongest: Skill[]; weakest: Skill[] };
  };
  feedback: { published: Published | null; draft?: Notes | null; revision?: number; updatedAt?: string | null };
}

export function displayDay(day: string) {
  return day.split("-").reverse().join("/");
}

export function displayTimestamp(timestamp: string) {
  return new Date(timestamp).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

function markdownText(text: string) {
  return text.trim().replace(/\s*\r?\n\s*/g, " ").replace(/[\\`*_[\]{}()#+.!|<>~&=:@-]/g, "\\$&");
}

function markdownParagraphs(text: string) {
  return text.trim().replace(/\r\n?/g, "\n").split(/\n(?:[ \t]*\n)+/)
    .map((paragraph) => paragraph.split("\n").map(markdownText).join("  \n"))
    .join("\n\n");
}

export function buildReportMarkdown(report: Report, draft: Notes | null) {
  const { student, period, metrics, feedback } = report;
  const { attendance, assignments, practice, skills, streak } = metrics;
  const periodLabel = periodTabs.find(([key]) => key === period.type)?.[1];
  const dateRange = `${displayDay(period.startDay)} – ${displayDay(period.endDay)}`;
  const attendanceTotal = attendance.held ? `${attendance.present + attendance.late}/${attendance.held} buổi` : "Chưa điểm danh";
  const overdueTitles = assignments.overdueTitles.slice(0, 3).map(markdownText).join(", ");
  const otherOverdue = assignments.overdueCount - Math.min(3, assignments.overdueTitles.length);
  const sections = [
    "# Phiếu báo cáo học tập",
    [
      `**Học sinh** ${markdownText(student.fullName)}`,
      `**Kỳ báo cáo** ${periodLabel} · ${dateRange}`,
      ...(draft ? ["**Bản nháp**"] : []),
    ].join("  \n"),
    "## Kết quả học tập",
    [
      "| Chỉ số | Kết quả |",
      "| --- | --- |",
      `| Chuyên cần | **${attendanceTotal}**${attendance.rate == null ? "" : ` (${attendance.rate}%)`} |`,
      `| Bài được giao | **${assignments.passed}/${assignments.total}** hoàn thành · ${assignments.overdueCount} quá hạn |`,
      `| Đề luyện tập | **${practice.problemsSolvedInPeriod}** đã giải · ${practice.submissionsInPeriod} lượt nộp |`,
      `| Bài học | **${practice.lessonsCompletedInPeriod}** hoàn thành |`,
      `| Quiz | **${practice.quizzesPassedInPeriod}/${practice.quizzesAttemptedInPeriod}** đạt |`,
    ].join("\n"),
  ];
  if (attendance.held) {
    sections.push(`**Điểm danh** ${attendance.present} đúng giờ · ${attendance.late} đi muộn · ${attendance.absent} vắng · ${attendance.excused} có phép`);
  }
  if (assignments.lateCount) sections.push(`**Nộp muộn** ${assignments.lateCount} bài`);
  if (overdueTitles) sections.push(`**Bài quá hạn** ${overdueTitles}${otherOverdue > 0 ? ` và ${otherOverdue} bài khác` : ""}`);
  if (practice.latestExam) {
    const { title, studentScoreText } = practice.latestExam;
    sections.push(`**Kiểm tra gần nhất** ${markdownText(title)} · ${markdownText(studentScoreText ?? "Chưa công bố điểm")}`);
  }
  if (streak > 0) sections.push(`**Chuỗi học hiện tại** ${streak} ngày`);
  if (skills.strongest.length || skills.weakest.length) {
    sections.push("## Kỹ năng hiện tại");
    if (skills.strongest.length) sections.push(`**Vững** ${skills.strongest.map((skill) => markdownText(skill.name)).join(", ")}`);
    if (skills.weakest.length) sections.push(`**Cần ôn** ${skills.weakest.map((skill) => markdownText(skill.name)).join(", ")}`);
  }
  const notes = draft ?? feedback.published?.fields;
  sections.push("## Nhận xét của giáo viên");
  const attribution = !draft && feedback.published
    ? [feedback.published.author, feedback.published.at && displayTimestamp(feedback.published.at)].filter(Boolean).join(" · ")
    : "";
  if (attribution) sections.push(`*${markdownText(attribution)}*`);
  if (notes?.comment) sections.push(markdownParagraphs(notes.comment));
  if (notes?.nextSteps) sections.push("## Mục tiêu tiếp theo", markdownParagraphs(notes.nextSteps));
  if (!notes?.comment && !notes?.nextSteps) sections.push("Chưa có nhận xét cho kỳ này.");

  return sections.join("\n\n") + "\n";
}
