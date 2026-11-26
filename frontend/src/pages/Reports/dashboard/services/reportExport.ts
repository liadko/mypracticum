import type { Workbook, Worksheet } from "exceljs";
import type { MentorSummary, StudentSummary } from "../types";
import type { SearchMentorsOptions } from "../types";
import { searchMentors } from "./mentorApi";
import {
  matchingStudents,
  trainingCenterName,
  type ContactReport,
  type Progress,
  type StudentFilters,
} from "./reportData";

import {
  fetchAllContacts,
  groupContactRows,
  type ContactDirectoryOptions,
  type ContactRow,
} from "./contactApi";

export interface ContactsExportContext {
  options: ContactDirectoryOptions;
  visible: ContactRow[];
  total: number;
  page: number;
}

export type ExportKind = "students" | "contacts" | "mentors";
export type ExportScope = "all" | "page";
export interface StudentExportContext {
  filters: StudentFilters;
  visible: StudentSummary[];
  total: number;
  page: number;
}
export interface MentorExportContext {
  options: SearchMentorsOptions;
  visible: MentorSummary[];
  total: number;
  page: number;
}
const studentColumns = [
  { header: "שם התלמיד/ה", key: "studentName", width: 25 },
  { header: "תעודת זהות", key: "taz", width: 15 },
  { header: "מחזור", key: "className", width: 22 },
  { header: "דוא״ל התלמיד/ה", key: "studentEmail", width: 32 },
  { header: "מצב חשבון", key: "status", width: 14 },
];
const studentFields = (student: StudentSummary) => ({
  studentName: `${student.firstName} ${student.lastName}`.trim(),
  taz: student.taz,
  className: student.className,
  studentEmail: student.email,
  status: student.status === "frozen" ? "בהקפאה" : "פעיל",
});
async function workbook(): Promise<Workbook> {
  const { default: ExcelJS } = await import("exceljs");
  const result = new ExcelJS.Workbook();
  result.creator = "תמורות פרקטיקום";
  result.created = new Date();
  return result;
}
function sheet(
  book: Workbook,
  name: string,
  columns: { header: string; key: string; width: number }[],
): Worksheet {
  const result = book.addWorksheet(name, {
    views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }],
  });
  result.columns = columns;
  result.getRow(1).height = 30;
  result.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FF17584F" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE8F3F0" },
    };
    cell.alignment = { horizontal: "right", vertical: "middle" };
  });
  result.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length },
  };
  for (const column of columns)
    if (/taz|phone|Phone/.test(column.key))
      result.getColumn(column.key).numFmt = "@";
  return result;
}
export async function createStudentWorkbook(
  students: StudentSummary[],
): Promise<Workbook> {
  const book = await workbook();
  const result = sheet(book, "תלמידים", [
    ...studentColumns,
    { header: "שעות טיפול במטופלים", key: "client", width: 22 },
    { header: "הדרכה מאושרת", key: "mentor", width: 18 },
    { header: "קליניקה פרטית", key: "privateClinic", width: 18 },
    { header: "מכסת קליניקה פרטית", key: "privateClinicCap", width: 23 },
    { header: "טיפול אישי", key: "therapist", width: 15 },
    { header: "ממתין לאישור", key: "pending", width: 18 },
    { header: "הצהרה חתומה", key: "signature", width: 20 },
  ]);
  students.forEach((student) =>
    result.addRow({
      ...studentFields(student),
      client: student.clientHours,
      mentor: student.mentorApprovedHours,
      privateClinic: student.privateClinicHours ?? "",
      privateClinicCap: student.privateClinicCap ?? "",
      therapist: student.therapistHours,
      pending: student.mentorPendingHours,
      signature: student.signatureSubmitted ? "הוגשה" : "טרם הוגשה",
    }),
  );
  return book;
}
export async function createContactsWorkbook(
  reports: ContactReport[],
): Promise<Workbook> {
  const book = await workbook();
  const contactColumns = [
    ...studentColumns,
    { header: "שם איש הקשר / ראשי תיבות", key: "contactName", width: 30 },
    { header: "מזהה איש הקשר", key: "contactId", width: 39 },
  ];
  const centerColumns = [
    ...contactColumns,
    { header: "שם המרכז", key: "centerName", width: 30 },
    { header: "עיר", key: "city", width: 20 },
    { header: "איש קשר במרכז", key: "centerPerson", width: 25 },
    { header: "טלפון במרכז", key: "centerPhone", width: 22 },
    { header: "שעות שדווחו", key: "hours", width: 16 },
  ];
  const centers = sheet(book, "מטופלים - מרכזי הכשרה", centerColumns);
  const privateClinic = sheet(book, "מטופלים - קליניקה פרטית", [
    ...contactColumns,
    { header: "שעות שדווחו", key: "hours", width: 16 },
  ]);
  const mentors = sheet(book, "מדריכים", [
    ...contactColumns,
    { header: "דוא״ל המדריך/ה", key: "email", width: 32 },
    { header: "טלפון", key: "phone", width: 22 },
    { header: "תחום התמחות", key: "specialty", width: 26 },
    { header: "שעות מאושרות", key: "approved", width: 18 },
    { header: "שעות ממתינות", key: "pending", width: 18 },
  ]);
  const therapists = sheet(book, "מטפלים אישיים", [
    ...contactColumns,
    { header: "טלפון", key: "phone", width: 22 },
    { header: "תחום התמחות", key: "specialty", width: 26 },
    { header: "שעות שדווחו", key: "hours", width: 16 },
  ]);
  let unknown: Worksheet | undefined;
  for (const report of reports) {
    const base = studentFields(report.student);
    for (const client of report.contacts.clients) {
      const row = {
        ...base,
        contactName: client.name,
        contactId: client.id,
        hours: client.hours,
        centerName: trainingCenterName(client),
        city: client.trainingCenter?.city || "",
        centerPerson: client.trainingCenter?.contactPerson || "",
        centerPhone: client.trainingCenter?.contactPhone || "",
      };
      if (client.institution === "trainingCenter") centers.addRow(row);
      else if (client.institution === "privateClinic")
        privateClinic.addRow(row);
      else {
        unknown ??= sheet(book, "מטופלים - מסגרת לא מוגדרת", centerColumns);
        unknown.addRow(row);
      }
    }
    report.contacts.mentors.forEach((contact) =>
      mentors.addRow({
        ...base,
        contactName: contact.name,
        contactId: contact.id,
        email: contact.email || "",
        phone: contact.phone || "",
        specialty: contact.specialty || "",
        approved: contact.approvedHours,
        pending: contact.pendingHours,
      }),
    );
    report.contacts.therapists.forEach((contact) =>
      therapists.addRow({
        ...base,
        contactName: contact.name,
        contactId: contact.id,
        phone: contact.phone || "",
        specialty: contact.specialty || "",
        hours: contact.hours,
      }),
    );
  }
  return book;
}
export async function createMentorWorkbook(
  mentors: MentorSummary[],
): Promise<Workbook> {
  const book = await workbook();
  const result = sheet(book, "מדריכים רשומים", [
    { header: "שם המדריך/ה", key: "name", width: 26 },
    { header: "דוא״ל", key: "email", width: 34 },
    { header: "מספר תלמידים", key: "studentCount", width: 18 },
    { header: "תלמידים משויכים", key: "students", width: 55 },
    { header: "שעות מאושרות", key: "approved", width: 18 },
    { header: "שעות ממתינות", key: "pending", width: 18 },
    { header: "הצהרה חתומה", key: "signature", width: 20 },
  ]);
  mentors.forEach((mentor) =>
    result.addRow({
      name: `${mentor.firstName} ${mentor.lastName}`.trim(),
      email: mentor.email,
      studentCount: mentor.studentCount,
      students:
        mentor.students
          ?.map((student) => `${student.firstName} ${student.lastName}`.trim())
          .join("; ") || "",
      approved: mentor.submittedHours.mentorApproved,
      pending: mentor.submittedHours.mentorPending,
      signature: mentor.signatureSubmitted ? "הוגשה" : "טרם הוגשה",
    }),
  );
  return book;
}
export async function fetchAllMentors(
  options: SearchMentorsOptions,
  progress?: Progress,
  signal?: AbortSignal,
): Promise<MentorSummary[]> {
  const mentors: MentorSummary[] = [];
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    signal?.throwIfAborted();
    const result = await searchMentors(
      { ...options, page, limit: 100 },
      signal,
    );
    mentors.push(...result.mentors);
    pages = result.totalPages;
    progress?.(`נטענו ${mentors.length} מתוך ${result.total} מדריכים`);
  }
  return mentors;
}
async function download(book: Workbook, name: string, signal?: AbortSignal) {
  const buffer = await book.xlsx.writeBuffer();
  signal?.throwIfAborted();
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}-${new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jerusalem" }).format(new Date())}.xlsx`;
  link.click();
  // Give the browser time to consume the URL before releasing the buffer.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export async function exportDashboard({
  kind,
  scope,
  students,
  mentors,
  contacts,
  progress,
  signal,
}: {
  kind: ExportKind;
  scope: ExportScope;
  students?: StudentExportContext;
  mentors?: MentorExportContext;
  contacts?: ContactsExportContext;
  progress?: Progress;
  signal?: AbortSignal;
}): Promise<number> {
  let book: Workbook, count: number;
  if (kind === "mentors") {
    if (scope === "page" && !mentors)
      throw new Error("ייצוא העמוד המוצג זמין מתוך רשימת המדריכים.");
    const rows =
      scope === "page" && mentors
        ? mentors.visible
        : await fetchAllMentors(mentors?.options || {}, progress, signal);
    count = rows.length;
    book = await createMentorWorkbook(rows);
  } else if (kind === "contacts") {
    let rows: ContactRow[];
    if (contacts)
      rows =
        scope === "page"
          ? contacts.visible
          : await fetchAllContacts(contacts.options, progress, signal);
    else if (students) {
      if (scope === "page" && !students.visible.length)
        throw new Error("לא נמצאו תלמידים בעמוד המוצג.");
      const filter = students.filters;
      rows = await fetchAllContacts(
        {
          studentQuery: filter.options.query,
          className: filter.options.className,
          status:
            filter.options.status ??
            (filter.options.includeFrozen ? "all" : "active"),
          studentCenter: filter.center,
          signatureMissingOnly: filter.signatureMissingOnly,
          overPrivateClinicCap: filter.options.overPrivateClinicCap,
          studentIds:
            scope === "page"
              ? students.visible.map((student) => student.id)
              : undefined,
        },
        progress,
        signal,
      );
    } else throw new Error("יש לפתוח רשימת תלמידים או אנשי קשר.");
    count = rows.length;
    book = await createContactsWorkbook(groupContactRows(rows));
  } else {
    if (!students)
      throw new Error("יש לפתוח את רשימת התלמידים כדי לייצא תלמידים.");
    const rows =
      scope === "page"
        ? students.visible
        : await matchingStudents(students.filters, progress, signal);
    count = rows.length;
    book = await createStudentWorkbook(rows);
  }
  if (!count) throw new Error("לא נמצאו נתונים לייצוא לפי הסינון שנבחר.");
  signal?.throwIfAborted();
  progress?.(`מכינים קובץ Excel עם ${count} רשומות`);
  await download(
    book,
    kind === "contacts"
      ? "אנשי-קשר-תלמידים"
      : kind === "mentors"
        ? "מדריכים-רשומים"
        : "תלמידים",
    signal,
  );
  return count;
}
