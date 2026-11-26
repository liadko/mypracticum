import type {
  ClientContact,
  MentorContact,
  StudentSummary,
  TherapistContact,
} from "../types";
import type { TrainingCenterDetails } from "../../../../types";
import { fetchWithAuth } from "./apiClient";
import { normalizeStudentSummary } from "./studentApi";

export interface ContactDirectoryOptions {
  query?: string;
  studentQuery?: string;
  className?: string;
  status?: "active" | "frozen" | "all";
  type?: "all" | "client" | "mentor" | "therapist";
  institution?: "all" | "trainingCenter" | "privateClinic";
  center?: string;
  studentCenter?: string;
  signatureMissingOnly?: boolean;
  overPrivateClinicCap?: boolean;
  studentIds?: string[];
  contactIds?: string[];
  sortBy?: "student" | "name" | "center" | "hours";
  sortDirection?: "asc" | "desc";
  page?: number;
  limit?: number;
}
export interface DirectoryContact {
  id: string;
  type: "client" | "mentor" | "therapist";
  name: string;
  email?: string;
  phone?: string;
  specialty?: string;
  clientInstitution?: string;
  clientTrainingCenterInfo?: string;
  trainingCenter?: TrainingCenterDetails;
  hours: number;
  approvedHours: number;
  pendingHours: number;
}
export interface ContactRow {
  mentorUserId?: string;
  student: StudentSummary;
  contact: DirectoryContact;
}
export interface ContactPage {
  contacts: ContactRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
interface ContactPageDTO extends Omit<ContactPage, "contacts"> {
  contacts: {
    mentorUserId?: string;
    student: Pick<
      StudentSummary,
      "id" | "firstName" | "lastName" | "email" | "taz" | "status"
    > & { class?: string };
    contact: DirectoryContact;
  }[];
}

export async function searchContacts(
  options: ContactDirectoryOptions = {},
  signal?: AbortSignal,
): Promise<ContactPage> {
  const data = await fetchWithAuth<ContactPageDTO>(
    "/v1/reports/contacts",
    {
      query: options.query?.trim(),
      studentQuery: options.studentQuery?.trim(),
      class: options.className === "all" ? "" : options.className,
      status: options.status || "active",
      type: options.type || "all",
      institution: options.institution || "all",
      center: options.center?.trim(),
      studentCenter: options.studentCenter?.trim(),
      signatureMissingOnly: options.signatureMissingOnly || undefined,
      overPrivateClinicCap: options.overPrivateClinicCap || undefined,
      studentIds: options.studentIds?.join(","),
      contactIds: options.contactIds?.join(","),
      sortBy: options.sortBy || "student",
      sortDirection: options.sortDirection || "asc",
      page: options.page || 1,
      limit: options.limit || 50,
    },
    signal,
  );
  return {
    ...data,
    contacts: data.contacts.map((row) => ({
      student: normalizeStudentSummary(row.student),
      mentorUserId: row.mentorUserId,
      contact: row.contact,
    })),
  };
}

export async function fetchAllContacts(
  options: ContactDirectoryOptions,
  progress?: (message: string) => void,
  signal?: AbortSignal,
): Promise<ContactRow[]> {
  const rows: ContactRow[] = [];
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    signal?.throwIfAborted();
    const result = await searchContacts(
      { ...options, page, limit: 1000 },
      signal,
    );
    rows.push(...result.contacts);
    pages = result.totalPages;
    progress?.(`נטענו ${rows.length} מתוך ${result.total} אנשי קשר`);
  }
  return rows;
}

export interface ContactReport {
  student: StudentSummary;
  contacts: {
    clients: ClientContact[];
    mentors: MentorContact[];
    therapists: TherapistContact[];
  };
}
export function groupContactRows(rows: ContactRow[]): ContactReport[] {
  const reports = new Map<string, ContactReport>();
  for (const { student, contact } of rows) {
    let report = reports.get(student.id);
    if (!report) {
      report = {
        student,
        contacts: { clients: [], mentors: [], therapists: [] },
      };
      reports.set(student.id, report);
    }
    if (contact.type === "client")
      report.contacts.clients.push({
        id: contact.id,
        name: contact.name,
        institution: contact.clientInstitution,
        trainingCenter: contact.trainingCenter,
        legacyTrainingCenterInfo: contact.clientTrainingCenterInfo,
        trainingCenterInfo: contact.clientTrainingCenterInfo,
        hours: contact.hours,
      });
    else if (contact.type === "mentor")
      report.contacts.mentors.push({ ...contact });
    else if (contact.type === "therapist")
      report.contacts.therapists.push({ ...contact });
  }
  return [...reports.values()];
}
