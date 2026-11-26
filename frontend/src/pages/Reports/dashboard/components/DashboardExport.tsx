import { useEffect, useRef, useState } from "react";
import { Download, Loader2, X } from "lucide-react";
import {
  exportDashboard,
  type ExportKind,
  type ExportScope,
  type StudentExportContext,
  type MentorExportContext,
  type ContactsExportContext,
} from "../services/reportExport";
import "./DashboardExport.css";

const choices: { kind: ExportKind; title: string; description: string }[] = [
  {
    kind: "students",
    title: "תלמידים",
    description: "סיכום השעות, המחזור, פרטי התלמיד ומצב החשבון",
  },
  {
    kind: "contacts",
    title: "אנשי קשר של התלמידים",
    description:
      "גיליונות נפרדים למרכזי הכשרה, קליניקה פרטית, מדריכים ומטפלים אישיים",
  },
  {
    kind: "mentors",
    title: "מדריכים רשומים",
    description: "חשבונות המדריכים במערכת, התלמידים המשויכים ושעות ההדרכה",
  },
];
export function DashboardExport({
  students,
  mentors,
  contacts,
  disabled = false,
  filterDescription = "",
}: {
  students?: StudentExportContext;
  mentors?: MentorExportContext;
  contacts?: ContactsExportContext;
  disabled?: boolean;
  filterDescription?: string;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ExportKind>(
    contacts ? "contacts" : mentors ? "mentors" : "students",
  );
  const [scope, setScope] = useState<ExportScope>("all");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  useEffect(
    () => () => {
      request.current?.abort();
    },
    [],
  );
  const close = () => {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setOpen(false);
  };
  const context =
    kind === "mentors"
      ? mentors
      : kind === "contacts" && contacts
        ? contacts
        : students;
  const currentPageAvailable = !!context;
  const total = context?.total;
  const pageCount = context?.visible.length;
  const unit =
    kind === "mentors" ? "מדריכים" : contacts ? "אנשי קשר" : "תלמידים";
  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    setResult("");
    setProgress("טוענים את הנתונים לייצוא…");
    try {
      const count = await exportDashboard({
        kind,
        scope,
        students,
        mentors,
        contacts,
        signal: controller.signal,
        progress: (text) => {
          if (!controller.signal.aborted) setProgress(text);
        },
      });
      if (!controller.signal.aborted) {
        setResult(
          `הקובץ מוכן: ${count} ${kind === "contacts" ? "אנשי קשר" : kind === "mentors" ? "מדריכים" : "תלמידים"}`,
        );
        setOpen(false);
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setError(
          error instanceof Error ? error.message : "הייצוא נכשל. נסו שוב.",
        );
    } finally {
      controller.abort();
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  };
  return (
    <div className="dashboard-export-control">
      <button
        type="button"
        className="dashboard-export-trigger"
        disabled={disabled}
        onClick={() => {
          setKind(contacts ? "contacts" : mentors ? "mentors" : "students");
          setScope("all");
          setError("");
          setProgress("");
          setOpen(true);
        }}
      >
        <Download size={18} />
        ייצוא לאקסל
      </button>
      {result && (
        <span className="dashboard-export-result" role="status">
          {result}
        </span>
      )}
      <dialog
        ref={dialog}
        className="dashboard-export-dialog"
        aria-labelledby="dashboard-export-title"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={() => {
          if (open) close();
        }}
      >
        <header>
          <div>
            <h2 id="dashboard-export-title">ייצוא לאקסל</h2>
            <p>בחרו מה לכלול בקובץ ואת היקף הייצוא.</p>
          </div>
          <button
            type="button"
            className="dashboard-export-close"
            onClick={close}
            aria-label="סגירת חלון הייצוא"
          >
            <X size={20} />
          </button>
        </header>
        <form onSubmit={start}>
          <fieldset disabled={busy}>
            <legend>מה לייצא?</legend>
            {choices
              .filter((choice) =>
                contacts
                  ? choice.kind === "contacts"
                  : students || choice.kind === "mentors",
              )
              .map((choice) => (
                <label
                  className={`dashboard-export-choice${kind === choice.kind ? " selected" : ""}`}
                  key={choice.kind}
                >
                  <input
                    type="radio"
                    name="export-kind"
                    value={choice.kind}
                    checked={kind === choice.kind}
                    onChange={() => {
                      setKind(choice.kind);
                      setScope("all");
                      setError("");
                    }}
                  />
                  <span>
                    <strong>{choice.title}</strong>
                    <small>{choice.description}</small>
                  </span>
                </label>
              ))}
          </fieldset>
          <div className="dashboard-export-context">
            {kind === "mentors" && !mentors ? (
              "כל המדריכים הרשומים במערכת. הסינון ברשימת התלמידים אינו חל על ייצוא זה."
            ) : (
              <>
                לפי הסינון הנוכחי
                {filterDescription ? `: ${filterDescription}` : ""}.
                {total !== undefined && (
                  <strong>
                    {" "}
                    {total} {unit} תואמים.
                  </strong>
                )}
              </>
            )}
            {kind === "contacts" && (
              <p>
                {contacts
                  ? "אנשי הקשר התואמים לסינון בתצוגה זו."
                  : "כל אנשי הקשר של התלמידים התואמים לסינון."}{" "}
                כל שורה משויכת לתלמיד אחד; אפשר לסנן לפי שם המרכז גם באקסל.
              </p>
            )}
          </div>
          <fieldset disabled={busy}>
            <legend>אילו עמודים?</legend>
            <label className="dashboard-export-scope">
              <input
                type="radio"
                name="export-scope"
                value="all"
                checked={scope === "all"}
                onChange={() => setScope("all")}
              />
              <span>
                <strong>כל התוצאות בכל העמודים</strong>
                <small>ברירת המחדל · כולל את כל התוצאות התואמות לסינון</small>
              </span>
            </label>
            <label className="dashboard-export-scope">
              <input
                type="radio"
                name="export-scope"
                value="page"
                checked={scope === "page"}
                disabled={!currentPageAvailable}
                onChange={() => setScope("page")}
              />
              <span>
                <strong>העמוד המוצג בלבד</strong>
                <small>
                  {currentPageAvailable
                    ? `${pageCount} ${unit} בעמוד ${context?.page}`
                    : "זמין מתוך רשימת המדריכים"}
                </small>
              </span>
            </label>
          </fieldset>
          {busy && (
            <p className="dashboard-export-progress" role="status">
              <Loader2 size={17} className="animate-spin" />
              {progress}
            </p>
          )}
          {error && (
            <p className="dashboard-export-error" role="alert">
              {error}
            </p>
          )}
          <footer>
            <button
              type="button"
              className="dashboard-export-cancel"
              onClick={close}
            >
              ביטול
            </button>
            <button
              type="submit"
              className="dashboard-export-trigger"
              disabled={busy}
            >
              {busy ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <Download size={18} />
              )}
              {busy ? "מכינים את הקובץ…" : "הורדת קובץ Excel"}
            </button>
          </footer>
        </form>
      </dialog>
    </div>
  );
}
