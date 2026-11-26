import { useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { PaginatedDirectory, type ColumnDef } from "./PaginatedDirectory";
import { DashboardExport } from "./DashboardExport";
import {
  searchContacts,
  type ContactDirectoryOptions,
  type ContactRow,
} from "../services/contactApi";

export type StudentDirectoryView =
  | "students"
  | "client"
  | "mentor"
  | "therapist";
const labels: Record<StudentDirectoryView, string> = {
  students: "תלמידים",
  client: "מטופלים",
  mentor: "מדריכי התלמידים",
  therapist: "מטפלים אישיים",
};
export function StudentDirectoryTabs({
  value,
  onChange,
}: {
  value: StudentDirectoryView;
  onChange: (view: StudentDirectoryView) => void;
}) {
  return (
    <nav
      className="student-directory-tabs"
      aria-label="תצוגת תלמידים ואנשי קשר"
    >
      {(Object.keys(labels) as StudentDirectoryView[]).map((view) => (
        <button
          type="button"
          key={view}
          aria-pressed={value === view}
          onClick={() => onChange(view)}
        >
          {labels[view]}
        </button>
      ))}
    </nav>
  );
}
export function ContactDirectory({
  type,
  classes,
  initialCenter = "",
  onSelectStudent,
  onShowStudents,
}: {
  type: Exclude<StudentDirectoryView, "students">;
  classes: string[];
  initialCenter?: string;
  onSelectStudent: (id: string) => void;
  onShowStudents: (options: ContactDirectoryOptions) => void;
}) {
  const [query, setQuery] = useState("");
  const [center, setCenter] = useState(type === "client" ? initialCenter : "");
  const [institution, setInstitution] =
    useState<ContactDirectoryOptions["institution"]>("all");
  const [className, setClassName] = useState("all");
  const [status, setStatus] =
    useState<ContactDirectoryOptions["status"]>("active");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] =
    useState<ContactDirectoryOptions["sortBy"]>("student");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [rows, setRows] = useState<ContactRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const options = useMemo<ContactDirectoryOptions>(
    () => ({
      type,
      query,
      center: type === "client" ? center : "",
      institution: type === "client" ? institution : "all",
      className,
      status,
      sortBy,
      sortDirection,
    }),
    [
      type,
      query,
      center,
      institution,
      className,
      status,
      sortBy,
      sortDirection,
    ],
  );
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const timer = setTimeout(async () => {
      try {
        const result = await searchContacts(
          { ...options, page, limit: 50 },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setRows(result.contacts);
        setTotal(result.total);
        setTotalPages(result.totalPages);
      } catch (err) {
        if (!controller.signal.aborted)
          setError(
            err instanceof Error ? err.message : "טעינת אנשי הקשר נכשלה",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [options, page, reload]);
  const centerName = (row: ContactRow) =>
    row.contact.trainingCenter?.name ||
    row.contact.clientTrainingCenterInfo ||
    "";
  const columns: ColumnDef<ContactRow>[] = [
    {
      key: "name",
      header: "איש הקשר",
      sortable: true,
      render: (row) => (
        <div>
          <strong>{row.contact.name}</strong>
          {row.contact.specialty && (
            <small className="block text-slate-500">
              {row.contact.specialty}
            </small>
          )}
        </div>
      ),
    },
    {
      key: "student",
      header: "תלמיד/ה",
      sortable: true,
      render: (row) => (
        <div>
          <span className="text-teal-800 font-semibold">
            {row.student.firstName} {row.student.lastName}
          </span>
          <small className="block text-slate-500">{row.student.email}</small>
          {row.student.status === "frozen" && (
            <small className="text-sky-700">בהקפאה</small>
          )}
        </div>
      ),
    },
    {
      key: "class",
      header: "מחזור",
      render: (row) => row.student.className || "—",
    },
  ];
  if (type === "client")
    columns.push(
      {
        key: "center",
        header: "מסגרת / מרכז הכשרה",
        sortable: true,
        render: (row) =>
          row.contact.clientInstitution === "privateClinic" ? (
            "קליניקה פרטית"
          ) : (
            <div>
              <strong>{centerName(row) || "מרכז הכשרה"}</strong>
              <small className="block text-slate-500">
                {row.contact.trainingCenter?.city}
              </small>
            </div>
          ),
      },
      {
        key: "centerPerson",
        header: "איש קשר במרכז",
        render: (row) =>
          row.contact.clientInstitution === "trainingCenter"
            ? row.contact.trainingCenter?.contactPerson || "—"
            : "—",
      },
      {
        key: "phone",
        header: "טלפון במרכז",
        render: (row) => (
          <bdi>
            {row.contact.clientInstitution === "trainingCenter"
              ? row.contact.trainingCenter?.contactPhone || "—"
              : "—"}
          </bdi>
        ),
      },
    );
  else
    columns.push(
      {
        key: "email",
        header: "דוא״ל",
        render: (row) => <bdi>{row.contact.email || "—"}</bdi>,
      },
      {
        key: "phone",
        header: "טלפון",
        render: (row) => <bdi>{row.contact.phone || "—"}</bdi>,
      },
    );
  columns.push({
    key: "hours",
    header: "שעות שדווחו",
    sortable: true,
    render: (row) => (
      <div>
        <strong>{row.contact.hours}</strong>
        {type === "mentor" && (
          <small className="block text-slate-500">
            {row.contact.approvedHours} מאושרות · {row.contact.pendingHours}{" "}
            ממתינות
          </small>
        )}
      </div>
    ),
  });
  const clear = () => {
    setQuery("");
    setCenter("");
    setInstitution("all");
    setClassName("all");
    setStatus("active");
    setPage(1);
    setSortBy("student");
    setSortDirection("asc");
  };
  const filters = (
    <div className="contact-directory-filters">
      <label>
        מחזור
        <select
          aria-label="מחזור אנשי הקשר"
          value={className}
          onChange={(e) => {
            setClassName(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">כל המחזורים</option>
          {classes.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label>
        מצב התלמידים
        <select
          aria-label="מצב תלמידים ברשימת אנשי הקשר"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as ContactDirectoryOptions["status"]);
            setPage(1);
          }}
        >
          <option value="active">פעילים בלבד</option>
          <option value="all">כולל תלמידים בהקפאה</option>
          <option value="frozen">בהקפאה בלבד</option>
        </select>
      </label>
      {type === "client" && (
        <>
          <label>
            מסגרת
            <select
              aria-label="מסגרת הטיפול"
              value={institution}
              onChange={(e) => {
                const value = e.target
                  .value as ContactDirectoryOptions["institution"];
                setInstitution(value);
                if (value === "privateClinic") setCenter("");
                setPage(1);
              }}
            >
              <option value="all">כל המסגרות</option>
              <option value="trainingCenter">מרכזי הכשרה</option>
              <option value="privateClinic">קליניקה פרטית</option>
            </select>
          </label>
          <label>
            מרכז הכשרה
            <input
              aria-label="חיפוש מרכז הכשרה"
              type="search"
              placeholder="שם המרכז, למשל אנוש"
              disabled={institution === "privateClinic"}
              value={center}
              onChange={(e) => {
                setCenter(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <button
            type="button"
            className="contact-directory-show-students"
            disabled={!center.trim()}
            onClick={() => onShowStudents(options)}
          >
            תלמידים במרכז זה
          </button>
        </>
      )}
    </div>
  );
  const filterDescription = [
    labels[type],
    query && `חיפוש: ${query}`,
    center && `מרכז: ${center}`,
    institution === "privateClinic" && "קליניקה פרטית",
    className !== "all" && className,
    status === "active"
      ? "פעילים בלבד"
      : status === "frozen"
        ? "בהקפאה בלבד"
        : "כולל תלמידים בהקפאה",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <PaginatedDirectory<ContactRow>
      title={labels[type]}
      subtitle="אנשי הקשר שהוזנו בידי התלמידים. לחיצה על שורה פותחת את פרטי התלמיד/ה."
      icon={<Users className="w-5 h-5 text-teal-700" />}
      query={query}
      onQueryChange={(value) => {
        setQuery(value);
        setPage(1);
      }}
      searchPlaceholder="חיפוש איש קשר או תלמיד לפי שם, דוא״ל או תעודת זהות"
      extraFilters={filters}
      headerActions={
        <DashboardExport
          contacts={{ options, visible: rows, total, page }}
          disabled={loading || !!error}
          filterDescription={filterDescription}
        />
      }
      isFiltered={
        !!center ||
        institution !== "all" ||
        className !== "all" ||
        status !== "active"
      }
      onClearFilters={clear}
      items={rows}
      total={total}
      page={page}
      totalPages={totalPages}
      onPageChange={setPage}
      columns={columns}
      sortBy={sortBy || "student"}
      sortDirection={sortDirection}
      onSort={(field) => {
        setSortBy(field as ContactDirectoryOptions["sortBy"]);
        setSortDirection(
          sortBy === field && sortDirection === "asc" ? "desc" : "asc",
        );
        setPage(1);
      }}
      onRowClick={(row) => onSelectStudent(row.student.id)}
      loading={loading}
      error={error}
      onRetry={() => setReload((value) => value + 1)}
      emptyText="לא נמצאו אנשי קשר לפי הסינון"
      itemKey={(row) => row.contact.id}
    />
  );
}
