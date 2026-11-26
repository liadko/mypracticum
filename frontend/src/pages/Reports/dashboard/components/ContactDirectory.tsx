import { useEffect, useMemo, useState } from "react";
import { Users, Snowflake, Clock, Filter } from "lucide-react";
import { PaginatedDirectory, type ColumnDef } from "./PaginatedDirectory";
import { MentorPageLink } from "./MentorPageLink";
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
  onSelectMentor,
  onShowStudents,
}: {
  type: Exclude<StudentDirectoryView, "students">;
  classes: string[];
  initialCenter?: string;
  onSelectStudent: (id: string) => void;
  onSelectMentor: (id: string) => void;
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
  const maxPageHours = Math.max(1, ...rows.map((row) => row.contact.hours));
  const barColor =
    type === "mentor"
      ? "bg-sky-600"
      : type === "therapist"
        ? "bg-amber-600"
        : "bg-teal-700";
  const columns: ColumnDef<ContactRow>[] = [
    {
      key: "name",
      header: "איש הקשר",
      sortable: true,
      render: (row) => (
        <div>
          <strong
            title={row.contact.name}
            className="block truncate text-xs font-bold text-slate-900"
          >
            {row.contact.name}
          </strong>
          {row.contact.specialty && (
            <small
              className="block truncate text-slate-500"
              title={row.contact.specialty}
            >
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
          <span
            title={`${row.student.firstName} ${row.student.lastName}`}
            className="block truncate text-teal-800 text-xs font-semibold"
          >
            {row.student.firstName} {row.student.lastName}
          </span>
          <small
            title={row.student.email}
            className="block truncate text-[10px] text-slate-500 mt-0.5"
          >
            {row.student.email}
          </small>
          {row.student.status === "frozen" && (
            <span className="inline-flex items-center gap-1 mt-1 rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
              <Snowflake size={11} />
              בהקפאה
            </span>
          )}
        </div>
      ),
    },
    {
      key: "class",
      header: "מחזור",
      render: (row) => (
        <span className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-200 text-[11px] font-bold inline-block max-w-full truncate">
          {row.student.className || "לא צוין"}
        </span>
      ),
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
            <span className="inline-flex rounded border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
              קליניקה פרטית
            </span>
          ) : (
            <div>
              <strong
                title={centerName(row)}
                className="block truncate text-xs text-slate-800"
              >
                {centerName(row) || "לא הוגדרה מסגרת"}
              </strong>
              <small
                title={row.contact.trainingCenter?.city}
                className="block truncate text-slate-500"
              >
                {row.contact.trainingCenter?.city}
              </small>
            </div>
          ),
      },
      {
        key: "centerPerson",
        header: "איש קשר במרכז",
        render: (row) => (
          <span
            className="block truncate"
            title={row.contact.trainingCenter?.contactPerson}
          >
            {row.contact.clientInstitution === "trainingCenter"
              ? row.contact.trainingCenter?.contactPerson || "—"
              : "—"}
          </span>
        ),
      },
      {
        key: "phone",
        header: "טלפון במרכז",
        render: (row) => (
          <bdi
            className="block truncate"
            title={row.contact.trainingCenter?.contactPhone}
          >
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
        render: (row) => (
          <bdi className="block truncate" title={row.contact.email}>
            {row.contact.email || "—"}
          </bdi>
        ),
      },
      {
        key: "phone",
        header: "טלפון",
        render: (row) => (
          <bdi className="block truncate" title={row.contact.phone}>
            {row.contact.phone || "—"}
          </bdi>
        ),
      },
    );
  columns.push({
    key: "hours",
    header: "שעות שדווחו",
    sortable: true,
    render: (row) => (
      <div
        className="inline-block min-w-24"
        title={`שעות שדווחו לאיש הקשר. אורך הפס ביחס למספר השעות הגבוה בעמוד (${maxPageHours}).`}
      >
        <div className="font-bold text-slate-900 text-xs tabular-nums">
          {row.contact.hours}{" "}
          <span className="text-[10px] font-normal text-slate-500">שעות</span>
        </div>
        <div
          className="w-24 bg-slate-200 h-1 rounded-full mt-1 overflow-hidden flex"
          aria-hidden="true"
        >
          <div
            className={`${barColor} h-full`}
            style={{
              width: `${((type === "mentor" ? row.contact.approvedHours : row.contact.hours) / maxPageHours) * 100}%`,
            }}
          />
          {type === "mentor" && (
            <div
              className="bg-amber-400 h-full"
              style={{
                width: `${(row.contact.pendingHours / maxPageHours) * 100}%`,
              }}
            />
          )}
        </div>
        {type === "mentor" && (
          <div className="flex items-center gap-2 mt-1 text-[10px] whitespace-nowrap">
            <span className="text-sky-700">
              {row.contact.approvedHours} מאושרות
            </span>
            {row.contact.pendingHours > 0 && (
              <span className="inline-flex items-center gap-0.5 text-amber-800">
                <Clock size={10} />
                {row.contact.pendingHours} ממתינות
              </span>
            )}
          </div>
        )}
      </div>
    ),
  });
  if (type === "mentor")
    columns.push({
      key: "mentorPage",
      header: "עמוד מדריך",
      align: "left",
      width: "160px",
      render: (row) => (
        <MentorPageLink
          mentorUserId={row.mentorUserId}
          onSelectMentor={onSelectMentor}
        />
      ),
    });
  const columnWidths: Record<string, string> =
    type === "client"
      ? {
          student: "18%",
          class: "13%",
          center: "20%",
          centerPerson: "14%",
          phone: "12%",
          hours: "120px",
        }
      : {
          student: "18%",
          class: "13%",
          email: "18%",
          phone: "11%",
          hours: "130px",
          mentorPage: "150px",
        };
  columns.forEach((column) => {
    column.width = columnWidths[column.key];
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
  const filterTag = (selected: boolean) =>
    `px-2.5 py-1 rounded transition border font-medium text-xs ${selected ? "bg-teal-800 text-white border-teal-800" : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"}`;
  const frozenSwitch = (
    <label className="flex items-center gap-2 text-sm text-slate-700 font-medium cursor-pointer select-none">
      <span>הצגת תלמידים בהקפאה</span>
      <button
        type="button"
        role="switch"
        aria-checked={status !== "active"}
        onClick={() => {
          setStatus(status === "active" ? "all" : "active");
          setPage(1);
        }}
        className={`reports-switch ${status !== "active" ? "reports-switch--on" : ""}`}
      >
        <span className="reports-switch__thumb" />
      </button>
    </label>
  );
  const filters = (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-slate-500 font-medium flex items-center gap-1 ml-1">
        <Filter size={14} className="text-slate-400" />
        מחזור:
      </span>
      {["all", ...classes].map((name) => (
        <button
          type="button"
          key={name}
          aria-pressed={className === name}
          className={filterTag(className === name)}
          onClick={() => {
            setClassName(name);
            setPage(1);
          }}
        >
          {name === "all" ? "כל המחזורים" : name}
        </button>
      ))}
      <button
        type="button"
        aria-pressed={status === "frozen"}
        className={`px-2.5 py-1 rounded transition border font-medium flex items-center gap-1.5 ${status === "frozen" ? "bg-sky-100 text-sky-900 border-sky-300 font-bold" : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"}`}
        onClick={() => {
          setStatus(status === "frozen" ? "all" : "frozen");
          setPage(1);
        }}
      >
        <Snowflake
          size={14}
          className={status === "frozen" ? "text-sky-700" : "text-slate-400"}
        />
        בהקפאה בלבד
      </button>
      {type === "client" && (
        <>
          <span className="text-slate-500 font-medium mr-2">מסגרת:</span>
          {(
            [
              ["all", "כל המסגרות"],
              ["trainingCenter", "מרכזי הכשרה"],
              ["privateClinic", "קליניקה פרטית"],
            ] as const
          ).map(([value, title]) => (
            <button
              type="button"
              key={value}
              aria-pressed={institution === value}
              className={filterTag(institution === value)}
              onClick={() => {
                setInstitution(value);
                if (value === "privateClinic") setCenter("");
                setPage(1);
              }}
            >
              {title}
            </button>
          ))}
          <div className="contact-directory-filters w-full border-t border-slate-100 mt-1 pt-2">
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
          </div>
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
        <div className="flex items-center flex-wrap gap-4">
          {frozenSwitch}
          <DashboardExport
            contacts={{ options, visible: rows, total, page }}
            disabled={loading || !!error}
            filterDescription={filterDescription}
          />
        </div>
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
      fixedLayout
      minTableWidth="960px"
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
