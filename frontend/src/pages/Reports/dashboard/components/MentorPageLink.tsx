import { ArrowUpLeft } from "lucide-react";

export function MentorPageLink({
  mentorUserId,
  onSelectMentor,
}: {
  mentorUserId?: string;
  onSelectMentor: (id: string) => void;
}) {
  if (!mentorUserId)
    return (
      <small className="block text-[10px] text-slate-400">
        ללא חשבון מדריך מקושר
      </small>
    );
  return (
    <a
      href={`/reports?tab=mentors&mentorId=${encodeURIComponent(mentorUserId)}`}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 transition"
      style={{ textDecoration: "none" }}
      onClick={(event) => {
        event.stopPropagation();
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        onSelectMentor(mentorUserId);
      }}
    >
      לעמוד המדריך/ה
      <ArrowUpLeft size={12} />
    </a>
  );
}
