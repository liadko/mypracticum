import React, { useState, useEffect, useMemo } from 'react';
import { Filter, Clock, CheckCircle2, FileX, Users, Snowflake, AlertTriangle } from 'lucide-react';
import type { StudentSummary } from '../types';
import { searchStudents, getStudentClasses } from '../services/studentApi';
import { PaginatedDirectory } from './PaginatedDirectory';
import type { ColumnDef } from './PaginatedDirectory';
import { matchingStudents, type StudentFilters } from '../services/reportData';
import { DashboardExport } from './DashboardExport';

interface StudentSearchProps {
  onSelectStudent: (studentId: string) => void;
}

export const StudentSearch: React.FC<StudentSearchProps> = ({ onSelectStudent }) => {
  const [query, setQuery] = useState<string>('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [classList, setClassList] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<string>('name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState<number>(1);
  const [signatureOnlyFilter, setSignatureOnlyFilter] = useState<boolean>(false);
  const [overCapOnly, setOverCapOnly] = useState<boolean>(false);
  // includeFrozen is the switch beside the title; frozenOnly is the chip among the filters.
  // Turning the chip on also turns the switch on, and turning the switch off clears the chip.
  const [includeFrozen, setIncludeFrozen] = useState<boolean>(false);
  const [frozenOnly, setFrozenOnly] = useState<boolean>(false);
  const statusFilter: 'active' | 'frozen' | 'all' = frozenOnly ? 'frozen' : includeFrozen ? 'all' : 'active';
  const [centerFilter, setCenterFilter] = useState('');
  const [scanProgress, setScanProgress] = useState('');
  const [reloadVersion, setReloadVersion] = useState(0);

  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [totalStudents, setTotalStudents] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Fetch classes from backend endpoint GET /api/v1/reports/classes
  useEffect(() => {
    let isMounted = true;
    getStudentClasses()
      .then((classes) => {
        if (isMounted && Array.isArray(classes)) {
          setClassList(classes);
        }
      })
      .catch((err) => {
        console.warn('Failed to load classes list:', err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const availableClasses = useMemo(() => {
    const fetchedStudentClasses = students.map((s) => s.className).filter(Boolean);
    const set = new Set([...classList, ...fetchedStudentClasses]);
    return Array.from(set).filter((c) => Boolean(c && c.trim())).sort();
  }, [classList, students]);

  const exportFilters = useMemo<StudentFilters>(() => ({
    options: { query, className: classFilter, sortBy, sortDirection, status: statusFilter, overPrivateClinicCap: overCapOnly },
    signatureMissingOnly: signatureOnlyFilter,
    center: centerFilter,
  }), [query, classFilter, sortBy, sortDirection, statusFilter, overCapOnly, signatureOnlyFilter, centerFilter]);

  useEffect(() => {
    const controller = new AbortController();
    setIsSearching(true);
    setSearchError(null);
    setScanProgress('');
    const timer = setTimeout(async () => {
      try {
        if (exportFilters.center.trim() || exportFilters.signatureMissingOnly) {
          const all = await matchingStudents(exportFilters, message => { if (!controller.signal.aborted) setScanProgress(message); }, controller.signal);
          if (controller.signal.aborted) return;
          setStudents(all.slice((page - 1) * 50, page * 50));
          setTotalStudents(all.length);
          setTotalPages(Math.max(1, Math.ceil(all.length / 50)));
        } else {
          const result = await searchStudents({ ...exportFilters.options, page, limit: 50 }, 50, controller.signal);
          if (controller.signal.aborted) return;
          setStudents(result.students);
          setTotalStudents(result.total);
          setTotalPages(result.totalPages);
        }
      } catch (error) {
        if (!controller.signal.aborted) setSearchError(error instanceof Error ? error.message : 'שגיאה בחיפוש תלמידים');
      } finally {
        if (!controller.signal.aborted) { setIsSearching(false); setScanProgress(''); }
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [exportFilters, page, reloadVersion]);
  const loadData = () => setReloadVersion(value => value + 1);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(field);
      setSortDirection('desc');
    }
    setPage(1);
  };

  const filteredStudents = students;

  const handleToggleSignatureFilter = () => {
    setSignatureOnlyFilter((prev) => !prev);
    setPage(1);
  };

  const handleClearFilters = () => {
    setQuery('');
    setClassFilter('all');
    setCenterFilter('');
    setSignatureOnlyFilter(false);
    setIncludeFrozen(false);
    setFrozenOnly(false);
    setOverCapOnly(false);
    setSortBy('name');
    setSortDirection('asc');
    setPage(1);
  };

  const columns: ColumnDef<StudentSummary>[] = [
    {
      key: 'name',
      header: 'שם מלא',
      sortable: true,
      render: (s) => (
        <div>
          <span className="block text-xs font-bold text-slate-900">
            {s.firstName} {s.lastName}
          </span>
          <span className="text-[10px] text-slate-500 font-normal sm:hidden">{s.email}</span>
        </div>
      ),
    },
    {
      key: 'class',
      header: 'מחזור',
      sortable: true,
      render: (s) => (
        <span className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-200 text-[11px] font-bold inline-block">
          {s.className || 'לא צוין'}
        </span>
      ),
    },
    {
      key: 'email',
      header: 'דוא"ל',
      sortable: true,
      render: (s) => <span className="font-mono text-xs text-slate-600">{s.email}</span>,
    },
    {
      key: 'clientHours',
      header: 'מטופלים',
      sortable: true,
      render: (s) => (
        <div className="inline-block" title="סכום שעות טיפול שהוגשו ושעות מנהלתיות ידניות">
          <div className="font-bold text-slate-900 text-xs">
            {s.clientHours} <span className="text-[10px] font-normal text-slate-500">/ 300 ש'</span>
          </div>
          <div className="w-14 bg-slate-200 h-1 rounded-full mt-0.5 overflow-hidden">
            <div
              className="bg-teal-700 h-full"
              style={{ width: `${Math.min(100, (s.clientHours / 300) * 100)}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'mentorApprovedHours',
      header: 'הדרכה מאושרת',
      sortable: true,
      render: (s) => (
        <div className="inline-block" title="סכום שעות הדרכה מאושרות ושעות מנהלתיות ידניות">
          <div className="font-bold text-slate-900 text-xs">
            {s.mentorApprovedHours} <span className="text-[10px] font-normal text-slate-500">/ 150 ש'</span>
          </div>
          <div className="w-14 bg-slate-200 h-1 rounded-full mt-0.5 overflow-hidden">
            <div
              className="bg-sky-600 h-full"
              style={{ width: `${Math.min(100, (s.mentorApprovedHours / 150) * 100)}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'privateClinicHours',
      header: 'קליניקה פרטית',
      sortable: true,
      render: (s) => {
        const hours = s.privateClinicHours ?? 0;
        const cap = s.privateClinicCap ?? 160;
        const over = hours > cap;
        const atCap = hours === cap;
        return (
          <div className="inline-block" title="שעות על מטופלים בקליניקה פרטית מתוך מכסת המחזור. שעות מנהלתיות לא נספרות.">
            <div className={`font-bold text-xs ${over ? 'text-rose-700' : atCap ? 'text-amber-700' : 'text-slate-900'}`}>
              {hours} <span className="text-[10px] font-normal text-slate-500">/ {cap} ש'</span>
            </div>
            {over && (
              <span className="inline-block mt-0.5 bg-rose-50 text-rose-800 border border-rose-200 px-1.5 rounded text-[10px] font-bold">
                חריגה
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'therapistHours',
      header: 'טיפול אישי',
      sortable: true,
      render: (s) => (
        <div className="inline-block" title="סכום שעות טיפול אישי שהוגשו ושעות מנהלתיות ידניות">
          <div className="font-bold text-slate-900 text-xs">
            {s.therapistHours} <span className="text-[10px] font-normal text-slate-500">/ 100 ש'</span>
          </div>
          <div className="w-14 bg-slate-200 h-1 rounded-full mt-0.5 overflow-hidden">
            <div
              className="bg-amber-600 h-full"
              style={{ width: `${Math.min(100, (s.therapistHours / 100) * 100)}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'mentorPendingHours',
      header: 'ממתין לאישור',
      sortable: true,
      render: (s) =>
        s.mentorPendingHours > 0 ? (
          <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded text-[11px] font-bold">
            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            {s.mentorPendingHours} שעות
          </span>
        ) : (
          <span className="text-slate-400 text-[11px] font-medium">אין ממתינים</span>
        ),
    },
    {
      key: 'status',
      header: 'סטטוס',
      sortable: true,
      align: 'center',
      render: (s) =>
        s.status === 'frozen' ? (
          <span className="inline-flex items-center gap-1 text-sky-900 bg-sky-50 border border-sky-300 px-2 py-0.5 rounded text-[11px] font-bold whitespace-nowrap">
            <Snowflake className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            בהקפאה
          </span>
        ) : (
          <span className="text-slate-400 text-[11px] font-medium">פעיל</span>
        ),
    },
    {
      key: 'signatureSubmitted',
      header: 'הצהרה חתומה',
      sortable: true,
      align: 'center',
      render: (s) =>
        s.signatureSubmitted === true ? (
          <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50 border border-emerald-300 px-2 py-0.5 rounded text-[11px] font-bold whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            הוגשה
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-amber-900 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded text-[11px] font-bold whitespace-nowrap">
            <FileX className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            טרם הוגשה
          </span>
        ),
    },
  ];

  const extraFilters = (
    <div className="flex flex-wrap items-center space-x-1.5 space-x-reverse gap-y-1 text-xs">
      <span className="text-slate-500 font-medium flex items-center gap-1 ml-1">
        <Filter className="w-3.5 h-3.5 text-slate-400" />
        מחזור:
      </span>

      <button
        onClick={() => {
          setClassFilter('all');
          setPage(1);
        }}
        className={`px-2.5 py-1 rounded transition border font-medium ${
          classFilter === 'all'
            ? 'bg-teal-800 text-white border-teal-800'
            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
        }`}
      >
        כל המחזורים
      </button>

      {availableClasses.map((cls) => (
        <button
          key={cls}
          onClick={() => {
            setClassFilter(cls);
            setPage(1);
          }}
          className={`px-2.5 py-1 rounded transition border font-medium ${
            classFilter === cls
              ? 'bg-teal-800 text-white border-teal-800'
              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
          }`}
        >
          {cls}
        </button>
      ))}

      <button
        onClick={handleToggleSignatureFilter}
        className={`px-2.5 py-1 rounded transition border font-medium flex items-center gap-1.5 ${
          signatureOnlyFilter
            ? 'bg-amber-100 text-amber-900 border-amber-300 font-bold'
            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
        }`}
      >
        <FileX className={`w-3.5 h-3.5 ${signatureOnlyFilter ? 'text-amber-700' : 'text-slate-400'}`} />
        <span>חסרה הצהרה חתומה</span>
      </button>

      <button
        onClick={() => {
          if (frozenOnly) {
            setFrozenOnly(false);
          } else {
            setFrozenOnly(true);
            setIncludeFrozen(true);
          }
          setPage(1);
        }}
        aria-pressed={frozenOnly}
        className={`px-2.5 py-1 rounded transition border font-medium flex items-center gap-1.5 ${
          frozenOnly
            ? 'bg-sky-100 text-sky-900 border-sky-300 font-bold'
            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
        }`}
      >
        <Snowflake className={`w-3.5 h-3.5 ${frozenOnly ? 'text-sky-700' : 'text-slate-400'}`} />
        <span>בהקפאה בלבד</span>
      </button>

      <button
        onClick={() => {
          setOverCapOnly((prev) => !prev);
          setPage(1);
        }}
        aria-pressed={overCapOnly}
        className={`px-2.5 py-1 rounded transition border font-medium flex items-center gap-1.5 ${
          overCapOnly
            ? 'bg-rose-100 text-rose-900 border-rose-300 font-bold'
            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
        }`}
      >
        <AlertTriangle className={`w-3.5 h-3.5 ${overCapOnly ? 'text-rose-700' : 'text-slate-400'}`} />
        <span>חריגה ממכסת קליניקה פרטית</span>
      </button>

      <label className="training-center-filter" htmlFor="training-center-filter">
        <strong>מרכז הכשרה</strong>
        <input id="training-center-filter" type="search" value={centerFilter} onChange={event => { setCenterFilter(event.target.value); setPage(1); }} placeholder="שם המרכז, למשל אנוש" />
        <small>{scanProgress || 'תלמידים עם לפחות מטופל אחד במרכז זה'}</small>
      </label>
    </div>
  );

  const frozenSwitch = (
    <label className="flex items-center gap-2 text-sm text-slate-700 font-medium cursor-pointer select-none">
      <span>הצגת תלמידים בהקפאה</span>
      <button
        type="button"
        role="switch"
        aria-checked={includeFrozen}
        onClick={() => {
          if (includeFrozen) {
            setIncludeFrozen(false);
            setFrozenOnly(false);
          } else {
            setIncludeFrozen(true);
          }
          setPage(1);
        }}
        className={`reports-switch ${includeFrozen ? 'reports-switch--on' : ''}`}
      >
        <span className="reports-switch__thumb" />
      </button>
    </label>
  );

  const filterDescription = [query && `חיפוש: ${query}`, classFilter !== 'all' && classFilter, centerFilter.trim() && `מרכז: ${centerFilter.trim()}`, signatureOnlyFilter && 'חסרה הצהרה חתומה', overCapOnly && 'חריגה ממכסת קליניקה פרטית', statusFilter === 'active' ? 'פעילים בלבד' : statusFilter === 'frozen' ? 'בהקפאה בלבד' : 'כולל תלמידים בהקפאה'].filter(Boolean).join(' · ');

  return (
    <PaginatedDirectory<StudentSummary>
      title="תלמידים"
      subtitle="איתור, סינון וסריקה של שעות הדיווחי קליניים עבור תלמידי הפרקטיקום"
      icon={<Users className="w-5 h-5 text-teal-700" />}
      query={query}
      onQueryChange={(q) => {
        setQuery(q);
        setPage(1);
      }}
      searchPlaceholder="חפש תלמיד לפי שם, דוא&quot;ל, מס' ת&quot;ז או מחזור לימודים..."
      extraFilters={extraFilters}
      headerActions={<div className="flex items-center flex-wrap gap-4">{frozenSwitch}<DashboardExport students={{ filters: exportFilters, visible: students, total: totalStudents, page }} disabled={isSearching || !!searchError} filterDescription={filterDescription} /></div>}
      isFiltered={classFilter !== 'all' || signatureOnlyFilter || includeFrozen || overCapOnly || !!centerFilter.trim()}
      onClearFilters={handleClearFilters}
      items={filteredStudents}
      total={totalStudents}
      page={page}
      totalPages={totalPages}
      onPageChange={(p) => setPage(p)}
      columns={columns}
      sortBy={sortBy}
      sortDirection={sortDirection}
      onSort={handleSort}
      onRowClick={(st) => onSelectStudent(st.id)}
      loading={isSearching}
      error={searchError}
      onRetry={loadData}
      emptyText="לא נמצאו תלמידים מתאימים"
      itemKey={(st) => st.id}
    />
  );
};
