import type { ClientContact, StudentSummary } from "../types";
import { searchStudents, type SearchStudentsOptions } from "./studentApi";
export type { ContactReport } from "./contactApi";
export interface StudentFilters {
  options: SearchStudentsOptions;
  signatureMissingOnly: boolean;
  center: string;
}
export type Progress = (message: string) => void;
export function studentOptions(filters: StudentFilters): SearchStudentsOptions {
  return {
    ...filters.options,
    center: filters.center,
    signatureMissingOnly: filters.signatureMissingOnly,
  };
}
export async function fetchAllStudents(
  options: SearchStudentsOptions,
  progress?: Progress,
  signal?: AbortSignal,
): Promise<StudentSummary[]> {
  const rows: StudentSummary[] = [];
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    signal?.throwIfAborted();
    const result = await searchStudents(
      { ...options, page, limit: 100 },
      100,
      signal,
    );
    rows.push(...result.students);
    pages = result.totalPages;
    progress?.(`נטענו ${rows.length} מתוך ${result.total} תלמידים`);
  }
  return rows;
}
export const trainingCenterName = (contact: ClientContact) =>
  contact.trainingCenter?.name?.trim() ||
  contact.legacyTrainingCenterInfo?.trim() ||
  contact.trainingCenterInfo?.trim() ||
  "";
export function matchingStudents(
  filters: StudentFilters,
  progress?: Progress,
  signal?: AbortSignal,
): Promise<StudentSummary[]> {
  return fetchAllStudents(studentOptions(filters), progress, signal);
}
