import type { ClientContact, StudentReport, StudentSummary } from "../types";
import {
  getStudentReport,
  searchStudents,
  type SearchStudentsOptions,
} from "./studentApi";
import { getJwtToken } from "./apiConfig";

export interface StudentFilters {
  options: SearchStudentsOptions;
  signatureMissingOnly: boolean;
  center: string;
}
export type ContactReport = Pick<StudentReport, "student" | "contacts">;
export type Progress = (message: string) => void;
const PAGE_SIZE = 100;
const reports = new Map<string, { value: ContactReport; expires: number }>();
let cacheToken = "";

export async function fetchAllStudents(
  options: SearchStudentsOptions,
  progress?: Progress,
  signal?: AbortSignal,
): Promise<StudentSummary[]> {
  const all: StudentSummary[] = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    signal?.throwIfAborted();
    const result = await searchStudents(
      { ...options, page, limit: PAGE_SIZE },
      PAGE_SIZE,
      signal,
    );
    if (page > 1 && result.students.length === 0)
      throw new Error("רשימת התלמידים השתנתה במהלך הטעינה. נסו שוב.");
    all.push(...result.students);
    totalPages = result.totalPages;
    progress?.(`נטענו ${all.length} מתוך ${result.total} תלמידים`);
  }
  return all;
}

/** Bounded, read-only contact lookup. The cache is short-lived and scoped to the signed-in account. */
export async function loadContactReports(
  students: StudentSummary[],
  progress?: Progress,
  signal?: AbortSignal,
): Promise<ContactReport[]> {
  const token = getJwtToken();
  if (token !== cacheToken) {
    reports.clear();
    cacheToken = token;
  }
  const output = new Array<ContactReport>(students.length);
  let cursor = 0,
    completed = 0,
    failed = false;
  const worker = async () => {
    while (!failed) {
      signal?.throwIfAborted();
      const index = cursor++;
      if (index >= students.length) return;
      const student = students[index];
      try {
        const cached = reports.get(student.id);
        let value =
          cached && cached.expires > Date.now() ? cached.value : undefined;
        if (!value) {
          const report = await getStudentReport(student.id, signal);
          value = { student: report.student, contacts: report.contacts };
          if (token === cacheToken)
            reports.set(student.id, { value, expires: Date.now() + 120_000 });
        }
        output[index] = value;
        completed++;
        progress?.(
          `נבדקו אנשי הקשר של ${completed} מתוך ${students.length} תלמידים`,
        );
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(4, students.length) }, worker),
  );
  signal?.throwIfAborted();
  return output;
}

export const trainingCenterName = (contact: ClientContact) =>
  contact.trainingCenter?.name?.trim() ||
  contact.legacyTrainingCenterInfo?.trim() ||
  contact.trainingCenterInfo?.trim() ||
  "";
const normalizeCenter = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLocaleLowerCase("he")
    .replace(/\s+/g, " ");
export function matchesCenter(contact: ClientContact, center: string): boolean {
  return (
    contact.institution === "trainingCenter" &&
    normalizeCenter(trainingCenterName(contact)).includes(
      normalizeCenter(center),
    )
  );
}

export async function matchingStudents(
  filters: StudentFilters,
  progress?: Progress,
  signal?: AbortSignal,
): Promise<StudentSummary[]> {
  let students = await fetchAllStudents(filters.options, progress, signal);
  if (filters.signatureMissingOnly)
    students = students.filter((student) => !student.signatureSubmitted);
  if (filters.center.trim()) {
    const details = await loadContactReports(students, progress, signal);
    const matching = new Set(
      details
        .filter((report) =>
          report.contacts.clients.some((contact) =>
            matchesCenter(contact, filters.center),
          ),
        )
        .map((report) => report.student.id),
    );
    students = students.filter((student) => matching.has(student.id));
  }
  return students;
}
