import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  supabase,
  DASHBOARD_STATE_TABLE,
  DASHBOARD_STATE_ROW_ID,
} from "../supabaseClient";
import "./styles.css";

const STUDENT_RECORDS_TABLE = "quran_student_records";

const LIMITS = {
  periodPass: 6,
  periodMax: 12,
  yearFinalMax: 56,
  yearFinalPass: 28,
  finalTotalMax: 80,
  finalTotalPass: 40,
};

const SCHOOLS = [
  { id: "school_1", label: "المدرسة الاولى" },
  { id: "school_2", label: "المدرسة الثانية" },
];

const GRADES = [
  { id: "g1", label: "اولى ثانوي" },
  { id: "g2_sci", label: "ثاني ثانوي-علمي" },
  { id: "g2_lit", label: "ثاني ثانوي-أدبي" },
  { id: "g3_sci", label: "ثالث ثانوي-علمي" },
  { id: "g3_lit", label: "ثالث ثانوي-أدبي" },
];

const FIELDS = [
  { id: "memorization", label: "حفظ" },
  { id: "recitation", label: "تلاوة" },
  { id: "tajweed", label: "تجويد" },
  { id: "meaning", label: "معنى" },
];

const YEAR_FINAL_FIELDS = [
  { id: "memorization", label: "حفظ", max: 20 },
  { id: "recitation", label: "تلاوة", max: 10 },
  { id: "tajweed", label: "تجويد", max: 10 },
  { id: "meaning", label: "معنى", max: 16 },
];

const CATEGORIES = [
  {
    id: "daily",
    label: "الأنشطة اليومية",
    divisor: 3,
    max: { memorization: 3, recitation: 2, tajweed: 2, meaning: 2 },
  },
  {
    id: "monthly",
    label: "متوسط التطبيقات",
    divisor: 4,
    max: { memorization: 4, recitation: 3, tajweed: 3, meaning: 2 },
  },
  {
    id: "periodEnd",
    label: "امتحانات نهاية الفترة",
    divisor: 4,
    max: { memorization: 7, recitation: 6, tajweed: 6, meaning: 5 },
  },
];

const CAT_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

const clamp = (val, max) => {
  const n = Number(val);
  return Number.isNaN(n) ? 0 : Math.max(0, Math.min(max, n));
};

const round2 = (n) => Number(n.toFixed(2));

const avg = (arr = []) =>
  arr.length ? round2(arr.reduce((a, b) => a + (Number(b) || 0), 0) / arr.length) : 0;

const zeroFields = () => ({ memorization: 0, recitation: 0, tajweed: 0, meaning: 0 });

const getFieldLabel = (catId, field) =>
  catId === "daily" && field.id === "meaning" ? "متابعة" : field.label;

const getCategoryApprovedMax = (cat) =>
  round2(FIELDS.reduce((acc, f) => acc + (cat.max[f.id] || 0), 0) / cat.divisor);

const normalizeCategory = (catId, raw) => {
  const { max } = CAT_MAP[catId];
  if (catId === "daily") {
    const attemptsByField = Object.fromEntries(
      FIELDS.map(({ id }) => {
        const list = raw?.attemptsByField?.[id];
        return [
          id,
          Array.isArray(list) && list.length
            ? list.map((v) => clamp(v, max[id]))
            : [clamp(raw?.[id] ?? 0, max[id])],
        ];
      })
    );
    return { attemptsByField };
  }
  if (catId === "monthly") {
    const src = Array.isArray(raw?.tests) && raw.tests.length ? raw.tests : [raw || {}];
    return {
      tests: src.map((t) =>
        Object.fromEntries(FIELDS.map(({ id }) => [id, clamp(t?.[id] ?? 0, max[id])]))
      ),
    };
  }
  return Object.fromEntries(FIELDS.map(({ id }) => [id, clamp(raw?.[id] ?? 0, max[id])]));
};

const normalizePeriod = (raw) => {
  const src = raw && typeof raw === "object"
    ? {
        daily: raw.daily,
        monthly: raw.monthly || raw.average || raw.quizzes,
        periodEnd: raw.periodEnd || raw.final || raw.periodExam,
      }
    : {};
  return Object.fromEntries(CATEGORIES.map(({ id }) => [id, normalizeCategory(id, src[id])]));
};

const normalizeStudent = (s) => ({
  ...s,
  period1: normalizePeriod(s.period1),
  period2: normalizePeriod(s.period2),
  yearFinal: Object.fromEntries(
    YEAR_FINAL_FIELDS.map(({ id, max }) => [id, clamp(s.yearFinal?.[id] ?? 0, max)])
  ),
});

const getCatSummary = (catId, data) => {
  const norm = normalizeCategory(catId, data);
  const { divisor } = CAT_MAP[catId];
  const values = {};
  if (catId === "daily") {
    FIELDS.forEach(({ id }) => (values[id] = avg(norm.attemptsByField[id])));
  } else if (catId === "monthly") {
    FIELDS.forEach(({ id }) => (values[id] = avg(norm.tests.map((t) => t[id]))));
  } else {
    FIELDS.forEach(({ id }) => (values[id] = round2(norm[id] ?? 0)));
  }
  const sum = FIELDS.reduce((acc, { id }) => acc + values[id], 0);
  return { values, approved: round2(sum / divisor) };
};

const getPeriodTotals = (period) => {
  const norm = normalizePeriod(period);
  const summaries = Object.fromEntries(
    CATEGORIES.map(({ id }) => [id, getCatSummary(id, norm[id])])
  );
  const yearWork = round2(
    summaries.daily.approved + summaries.monthly.approved + summaries.periodEnd.approved
  );
  return { summaries, yearWork, total: yearWork };
};

const evaluateFinalOutcome = (student) => {
  const norm = normalizeStudent(student);
  const p1 = getPeriodTotals(norm.period1);
  const p2 = getPeriodTotals(norm.period2);
  const periodsCombined = round2(p1.total + p2.total);
  const yearFinalTotal = round2(
    YEAR_FINAL_FIELDS.reduce((acc, f) => acc + (Number(norm.yearFinal[f.id]) || 0), 0)
  );
  const grandTotal = round2(periodsCombined + yearFinalTotal);
  const meetsYearFinalCondition = yearFinalTotal >= LIMITS.yearFinalPass;
  const isPassed = meetsYearFinalCondition && grandTotal >= LIMITS.finalTotalPass;
  return {
    p1Total: p1.total,
    p2Total: p2.total,
    periodsCombined,
    yearFinalTotal,
    grandTotal,
    meetsYearFinalCondition,
    isPassed,
  };
};

const buildStudentRecordPayload = (student) => {
  const norm = normalizeStudent(student);
  const p1 = getPeriodTotals(norm.period1);
  const p2 = getPeriodTotals(norm.period2);
  const finalEval = evaluateFinalOutcome(norm);
  return {
    ...norm,
    computed: {
      period1: { yearWork: p1.yearWork, total: p1.total, summaries: p1.summaries },
      period2: { yearWork: p2.yearWork, total: p2.total, summaries: p2.summaries },
      final: finalEval,
    },
  };
};

const newStudent = (name, idx = 0) =>
  normalizeStudent({
    id: `stu_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    period1: {},
    period2: {},
    yearFinal: zeroFields(),
  });

const IslamicBadgeIcon = () => (
  <svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <rect x="7" y="7" width="22" height="22" rx="2" stroke="#d8c37a" strokeWidth="1.6" />
    <rect x="18" y="2.5" width="22" height="22" rx="2" transform="rotate(45 18 2.5)" stroke="#d8c37a" strokeWidth="1.6" />
    <circle cx="18" cy="18" r="5" stroke="#85e065" strokeWidth="1.5" />
  </svg>
);

export default function GradeSheet3({ schoolId, gradeId, sectionId, navigate }) {
  const [db, setDb] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const isHydrated = useRef(false);
  const prevStudentsMapRef = useRef(new Map());

  const [activeTab, setActiveTab] = useState("period1");
  const [newStudentName, setNewStudentName] = useState("");
  const [isRosterOpen, setIsRosterOpen] = useState(false);
  const [rosterText, setRosterText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pulseTick, setPulseTick] = useState(0);

  const [modalStudentId, setModalStudentId] = useState(null);

  useEffect(() => {
    let active = true;
    supabase
      .from(DASHBOARD_STATE_TABLE)
      .select("payload")
      .eq("id", DASHBOARD_STATE_ROW_ID)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setSyncError("تعذر تحميل البيانات من قاعدة البيانات السحابية.");
        else if (data?.payload && Object.keys(data.payload).length) {
          setDb(data.payload);
          const initialStudents =
            data.payload?.[schoolId]?.[gradeId]?.sections?.find((s) => s.id === sectionId)?.students || [];
          const map = new Map();
          initialStudents.forEach((st) => {
            if (st?.id) map.set(st.id, JSON.stringify(normalizeStudent(st)));
          });
          prevStudentsMapRef.current = map;
        }
        isHydrated.current = true;
        setIsLoading(false);
      });
    return () => { active = false; };
  }, [schoolId, gradeId, sectionId]);

  useEffect(() => {
    if (!isHydrated.current || isLoading || !db) return;

    supabase
      .from(DASHBOARD_STATE_TABLE)
      .upsert({ id: DASHBOARD_STATE_ROW_ID, payload: db }, { onConflict: "id" })
      .then(({ error }) =>
        setSyncError(error ? "حدث خطأ أثناء حفظ الدرجات في قاعدة البيانات." : "")
      );

    const currentSectionStudents =
      db?.[schoolId]?.[gradeId]?.sections?.find((s) => s.id === sectionId)?.students || [];

    const changedPayloads = [];
    const nextMap = new Map();

    currentSectionStudents.forEach((rawStudent) => {
      if (!rawStudent?.id) return;
      const norm = normalizeStudent(rawStudent);
      const serialized = JSON.stringify(norm);
      nextMap.set(norm.id, serialized);

      if (prevStudentsMapRef.current.get(norm.id) !== serialized) {
        changedPayloads.push({
          student_id: norm.id,
          school_id: schoolId,
          grade_id: gradeId,
          section_id: sectionId,
          student_payload: buildStudentRecordPayload(norm),
          updated_at: new Date().toISOString(),
        });
      }
    });

    prevStudentsMapRef.current = nextMap;

    if (!changedPayloads.length) return;

    const timer = setTimeout(() => {
      supabase
        .from(STUDENT_RECORDS_TABLE)
        .upsert(changedPayloads, { onConflict: "student_id" })
        .then(({ error }) => {
          if (error) {
            console.error("Failed to sync student record in GradeSheet3:", error);
          }
        });
    }, 1500);

    return () => clearTimeout(timer);
  }, [db, isLoading, schoolId, gradeId, sectionId]);

  const schoolObj = SCHOOLS.find((s) => s.id === schoolId);
  const schoolName = db?.schoolNames?.[schoolId]?.trim() || schoolObj?.label || "";
  const gradeObj = GRADES.find((g) => g.id === gradeId);
  const activeSection = db?.[schoolId]?.[gradeId]?.sections?.find((s) => s.id === sectionId) || null;

  const sortedStudents = useMemo(() => {
    return (activeSection?.students || [])
      .map(normalizeStudent)
      .sort((a, b) =>
        (a.name || "").trim().localeCompare((b.name || "").trim(), "ar", { sensitivity: "base" })
      );
  }, [activeSection?.students]);

  const displayedStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedStudents.filter((st) => {
      if (q && !(st.name || "").toLowerCase().includes(q)) return false;
      if (statusFilter === "all") return true;
      const passed =
        activeTab === "thirdAndFinal"
          ? evaluateFinalOutcome(st).isPassed
          : getPeriodTotals(st[activeTab]).total >= LIMITS.periodPass;
      return statusFilter === "passed" ? passed : !passed;
    });
  }, [sortedStudents, searchQuery, statusFilter, activeTab]);

  const updateSection = (updater) => {
    setDb((prev) => {
      if (!prev?.[schoolId]?.[gradeId]) return prev;
      const sections = prev[schoolId][gradeId].sections.map((sec) =>
        sec.id === sectionId ? updater(sec) : sec
      );
      return {
        ...prev,
        [schoolId]: { ...prev[schoolId], [gradeId]: { ...prev[schoolId][gradeId], sections } },
      };
    });
  };

  const updateStudent = (studentId, fn) => {
    updateSection((sec) => ({
      ...sec,
      students: sec.students.map((s) => (s.id === studentId ? fn(normalizeStudent(s)) : s)),
    }));
  };

  const addDailyAttempt = (fieldId) => {
    updateSection((sec) => ({
      ...sec,
      students: sec.students.map((raw) => {
        const st = normalizeStudent(raw);
        const attempts = st[activeTab].daily.attemptsByField;
        return {
          ...st,
          [activeTab]: {
            ...st[activeTab],
            daily: { attemptsByField: { ...attempts, [fieldId]: [...attempts[fieldId], 0] } },
          },
        };
      }),
    }));
    setPulseTick((n) => n + 1);
  };

  const addMonthlyTest = () => {
    updateSection((sec) => ({
      ...sec,
      students: sec.students.map((raw) => {
        const st = normalizeStudent(raw);
        return {
          ...st,
          [activeTab]: {
            ...st[activeTab],
            monthly: { tests: [...st[activeTab].monthly.tests, zeroFields()] },
          },
        };
      }),
    }));
    setPulseTick((n) => n + 1);
  };

  const removeStudentDailyAttempt = (studentId, fieldId, idx) => {
    updateStudent(studentId, (st) => {
      const p = st[activeTab];
      const currentList = p.daily.attemptsByField[fieldId];
      if (currentList.length <= 1) return st;
      return {
        ...st,
        [activeTab]: {
          ...p,
          daily: {
            attemptsByField: {
              ...p.daily.attemptsByField,
              [fieldId]: currentList.filter((_, i) => i !== idx),
            },
          },
        },
      };
    });
  };

  const removeStudentMonthlyTest = (studentId, idx) => {
    updateStudent(studentId, (st) => {
      const p = st[activeTab];
      if (p.monthly.tests.length <= 1) return st;
      return {
        ...st,
        [activeTab]: {
          ...p,
          monthly: {
            tests: p.monthly.tests.filter((_, i) => i !== idx),
          },
        },
      };
    });
  };

  const handlePeriodScoreChange = (studentId, catId, fieldId, val, index = 0) => {
    const num = val === "" ? 0 : clamp(val, CAT_MAP[catId].max[fieldId]);
    updateStudent(studentId, (st) => {
      const p = st[activeTab];
      if (catId === "daily") {
        const next = [...p.daily.attemptsByField[fieldId]];
        next[index] = num;
        return { ...st, [activeTab]: { ...p, daily: { attemptsByField: { ...p.daily.attemptsByField, [fieldId]: next } } } };
      }
      if (catId === "monthly") {
        const next = p.monthly.tests.map((t, i) => (i === index ? { ...t, [fieldId]: num } : t));
        return { ...st, [activeTab]: { ...p, monthly: { tests: next } } };
      }
      return { ...st, [activeTab]: { ...p, [catId]: { ...p[catId], [fieldId]: num } } };
    });
  };

  const handleSaveRoster = (e) => {
    e.preventDefault();
    const names = rosterText.split(/\r?\n|,|،|;/).map((s) => s.trim()).filter(Boolean);
    updateSection((sec) => {
      const pool = (sec.students || []).map(normalizeStudent);
      const next = names.map((name, idx) => {
        const matchIdx = pool.findIndex((s) => (s.name || "").trim() === name);
        return matchIdx !== -1 ? pool.splice(matchIdx, 1)[0] : newStudent(name, idx);
      });
      return { ...sec, students: next };
    });
    setIsRosterOpen(false);
  };

  const handleDeleteStudent = (studentId) => {
    if (!window.confirm("هل تريد حذف هذا الطالب من الشعبة؟")) return;
    updateSection((sec) => ({
      ...sec,
      students: sec.students.filter((s) => s.id !== studentId),
    }));
  };

  const tabTitle =
    activeTab === "period1"
      ? "الفترة الأولى"
      : activeTab === "period2"
      ? "الفترة الثانية"
      : "الفترة الثالثة والنتيجة النهائية";

  const handleDownloadPDF = () => {
    const orig = document.title;
    document.title = `${gradeObj?.label || ""} - ${activeSection?.name || ""} (${tabTitle})`;
    window.print();
    setTimeout(() => { document.title = orig; }, 300);
  };

  const modalIndex = useMemo(
    () => displayedStudents.findIndex((s) => s.id === modalStudentId),
    [displayedStudents, modalStudentId]
  );
  const modalStudent = modalIndex !== -1 ? displayedStudents[modalIndex] : null;

  const renderNumberInput = (value, max, ariaLabel, onChange) => (
    <input
      type="number"
      min="0"
      max={max}
      step="0.5"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="qb-grade-input qb-compact-input"
      aria-label={ariaLabel}
    />
  );

  if (isLoading || !db || !schoolObj || !gradeObj || !activeSection) {
    return (
      <div lang="ar" dir="rtl" translate="no" className="qb-app notranslate">
        <header className="qb-header">
          <div className="qb-header-brand">
            <IslamicBadgeIcon />
            <h1 className="qb-main-title">دفتر درجات القرآن الكريم</h1>
          </div>
          <button className="qb-back-btn" onClick={() => navigate("/")}>العودة للصفحة الرئيسية</button>
        </header>
        <main className="qb-container">
          <div className="qb-sheet-banner">
            {isLoading ? "جاري تحميل بيانات الشعبة من قاعدة البيانات..." : syncError || "لم يتم العثور على الشعبة المطلوبة."}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div lang="ar" dir="rtl" translate="no" className="qb-app notranslate">
      <header className="qb-header qb-no-print">
        <div className="qb-header-brand">
          <IslamicBadgeIcon />
          <h1 className="qb-main-title">دفتر درجات القرآن الكريم - {tabTitle}</h1>
        </div>
        <button type="button" onClick={() => navigate("/")} className="qb-back-btn">« العودة للصفحة الرئيسية</button>
      </header>

      <div className="qb-ornament-bar qb-no-print" />

      <main className="qb-container qb-sheet-page">
        {syncError && <div className="qb-sheet-banner qb-no-print" style={{ marginBottom: 14 }}>{syncError}</div>}

        <div className="qb-print-only-header">
          {gradeObj.label} - {activeSection.name} ({tabTitle})
        </div>

        <div className="qb-sheet-topline qb-no-print">
          <div className="qb-sheet-school-info">
            معلومات الشعبة — {tabTitle}
            <div className="qb-sheet-school-path">{schoolName} ← {gradeObj.label} ← {activeSection.name}</div>
            <div className="qb-student-count">عدد الطلاب المعروضين: {displayedStudents.length} / {activeSection.students?.length || 0}</div>
          </div>
          <button type="button" className="qb-pdf-btn" onClick={handleDownloadPDF}>حفظ نسخة {tabTitle} (PDF) ▣</button>
        </div>

        <div className="qb-term-switcher qb-no-print">
          {[
            { id: "period1", label: "الفترة الأولى" },
            { id: "period2", label: "الفترة الثانية" },
            { id: "thirdAndFinal", label: "الفترة الثالثة والنتيجة النهائية" },
          ].map((t) => (
            <button key={t.id} type="button" onClick={() => setActiveTab(t.id)} className={`qb-term-btn ${activeTab === t.id ? "active" : ""}`}>
              {t.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newStudentName.trim()) return;
            updateSection((sec) => ({ ...sec, students: [...sec.students, newStudent(newStudentName)] }));
            setNewStudentName("");
          }}
          className="qb-add-student-row qb-no-print"
        >
          <input
            type="text"
            value={newStudentName}
            onChange={(e) => setNewStudentName(e.target.value)}
            placeholder="اسم الطالب..."
            className="qb-input"
            aria-label="اسم الطالب"
          />
          <button type="submit" className="qb-primary-btn">+ إضافة طالب</button>
          <button
            type="button"
            onClick={() => {
              setRosterText(sortedStudents.map((s) => s.name.trim()).filter(Boolean).join("\n"));
              setIsRosterOpen((v) => !v);
            }}
            className="qb-secondary-btn"
          >
            قائمة أسماء الشعبة ({sortedStudents.length})
          </button>
        </form>

        {isRosterOpen && (
          <form onSubmit={handleSaveRoster} className="qb-roster-drawer qb-no-print">
            <label htmlFor="qb-bulk-students-3-input" style={{ display: "block", fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>
              أسماء طلاب الشعبة:
            </label>
            <textarea
              id="qb-bulk-students-3-input"
              value={rosterText}
              onChange={(e) => setRosterText(e.target.value)}
              placeholder={""}
              className="qb-bulk-textarea"
            />
            <div className="qb-roster-actions">
              <button type="submit" className="qb-primary-btn">حفظ</button>
              <button type="button" onClick={() => setIsRosterOpen(false)} className="qb-secondary-btn">إلغاء</button>
            </div>
          </form>
        )}

        <div className="qb-filter-toolbar qb-no-print">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن اسم طالب..."
            className="qb-search-input"
            aria-label="بحث عن اسم طالب"
          />
          <div className="qb-status-filter-group">
            <label htmlFor="qb-status-select" style={{ fontSize: 13, fontWeight: 700 }}>تصنيف الجدول:</label>
            <select id="qb-status-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="qb-filter-select">
              <option value="all">كل الطلاب</option>
              <option value="passed">الطلاب الناجحين</option>
              <option value="failed">الطلاب الراسبين</option>
            </select>
          </div>
        </div>

        {(activeTab === "period1" || activeTab === "period2") && (
          <>
            <div
              key={`${activeTab}-screen-${pulseTick}`}
              className={`qb-grade-table-wrap qb-screen-only-table ${pulseTick > 0 ? "qb-pulse-added" : "qb-view-transition"}`}
            >
              <table className="qb-grade-table qb-tight-table">
                <thead>
                  <tr>
                    <th className="qb-print-hide-col" rowSpan="2" style={{ width: 78, minWidth: 78 }}>التفاصيل</th>
                    <th className="student-name-cell" rowSpan="2">اسم الطالب</th>
                    {CATEGORIES.map((cat) => (
                      <th key={cat.id} colSpan={5}>
                        <div className="qb-cat-header-inner">
                          <span>{cat.label}</span>
                          {cat.id === "monthly" && (
                            <button
                              type="button"
                              onClick={addMonthlyTest}
                              className="qb-mini-plus-btn"
                              title="إضافة اختبار تطبيق جديد لجميع الطلاب"
                            >
                              +
                            </button>
                          )}
                        </div>
                      </th>
                    ))}
                    <th className="grade-cell qb-yearwork-header" rowSpan="2">أعمال<br />السنة<span className="qb-max-sub">(من 12)</span></th>
                    <th className="total-cell" rowSpan="2">مجموع <br />الفترة<span className="qb-sub-note">(من {LIMITS.periodMax})</span></th>
                    <th className="status-cell" rowSpan="2">الحالة</th>
                  </tr>
                  <tr>
                    {CATEGORIES.map((cat) => {
                      const approvedMax = getCategoryApprovedMax(cat);
                      return (
                        <React.Fragment key={`hdr-${cat.id}`}>
                          {FIELDS.map((f) => {
                            const fLabel = getFieldLabel(cat.id, f);
                            return (
                              <th
                                key={`${cat.id}-${f.id}`}
                                className={`grade-cell ${cat.id === "daily" || cat.id === "monthly" ? "qb-wide-field-col" : "qb-narrow-field-col"}`}
                              >
                                <div
                                  className="qb-field-header-inner"
                                  style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: 3,
                                  }}
                                >
                                  {cat.id === "daily" && (
                                    <button
                                      type="button"
                                      onClick={() => addDailyAttempt(f.id)}
                                      className="qb-mini-plus-btn qb-mini-plus-sm"
                                      title={`إضافة درجة ${fLabel} جديدة لجميع الطلاب`}
                                    >
                                      +
                                    </button>
                                  )}
                                  <span className="qb-single-word-title">{fLabel}</span>
                                </div>
                                <span className="qb-max-sub">({cat.max[f.id]})</span>
                              </th>
                            );
                          })}
                          <th key={`${cat.id}-app`} className="grade-cell qb-approved-header qb-approved-col">
                            <span className="qb-single-word-title">المعتمد</span>
                            <span className="qb-max-sub">(من {approvedMax})</span>
                          </th>
                        </React.Fragment>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {displayedStudents.map((st) => {
                    const p = st[activeTab];
                    const { summaries, yearWork, total } = getPeriodTotals(p);
                    const passed = total >= LIMITS.periodPass;

                    return (
                      <tr key={st.id} className="qb-attempt-row">
                        <td className="qb-print-hide-col" style={{ width: 78, minWidth: 78 }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4, justifyContent: "center", alignItems: "center" }}>
                            <button
                              type="button"
                              className="qb-secondary-btn"
                              style={{ padding: "3px 8px", fontSize: 11.5, whiteSpace: "nowrap", width: "100%" }}
                              onClick={() => setModalStudentId(st.id)}
                            >
                              التفاصيل
                            </button>
                            <button
                              type="button"
                              className="qb-delete-btn"
                              style={{ padding: "3px 8px", fontSize: 11.5, whiteSpace: "nowrap", width: "100%" }}
                              onClick={() => handleDeleteStudent(st.id)}
                            >
                              حذف
                            </button>
                          </div>
                        </td>
                        <td className="student-name-cell">{st.name}</td>

                        {FIELDS.map((f) => (
                          <td
                            key={`daily-${f.id}`}
                            className="grade-cell qb-readonly-avg-cell qb-wide-field-col"
                          >
                            {summaries.daily.values[f.id]}
                          </td>
                        ))}
                        <td className="grade-cell qb-approved-cell qb-approved-col">{summaries.daily.approved}</td>

                        {FIELDS.map((f) => (
                          <td
                            key={`monthly-${f.id}`}
                            className="grade-cell qb-readonly-avg-cell qb-wide-field-col"
                          >
                            {summaries.monthly.values[f.id]}
                          </td>
                        ))}
                        <td className="grade-cell qb-approved-cell qb-approved-col">{summaries.monthly.approved}</td>

                        {FIELDS.map((f) => (
                          <td key={`end-${f.id}`} className="grade-cell qb-narrow-field-col">
                            {renderNumberInput(
                              p.periodEnd[f.id],
                              CAT_MAP.periodEnd.max[f.id],
                              `${st.name} - ${f.label}`,
                              (v) => handlePeriodScoreChange(st.id, "periodEnd", f.id, v)
                            )}
                          </td>
                        ))}
                        <td className="grade-cell qb-approved-cell qb-approved-col">{summaries.periodEnd.approved}</td>

                        <td className="grade-cell qb-yearwork-cell qb-approved-col">{yearWork}</td>
                        <td className="total-cell"><span className="qb-total-value">{total}</span></td>
                        <td className="status-cell">
                          <span className={`qb-badge ${passed ? "pass" : "fail"}`}>{passed ? "ناجح" : "راسب"}</span>
                        </td>
                      </tr>
                    );
                  })}
                  {!displayedStudents.length && (
                    <tr><td colSpan={20} className="qb-sheet-empty">لا توجد نتائج مطابقة للبحث أو التصنيف الحالي.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="qb-print-only-table-wrap">
              <table className="qb-print-summary-table">
                <thead>
                  <tr>
                    <th rowSpan="2" className="qb-p-name">اسم الطالب</th>
                    <th colSpan="5">الأنشطة اليومية</th>
                    <th colSpan="5">متوسط التطبيقات</th>
                    <th colSpan="5">امتحانات نهاية الفترة</th>
                    <th rowSpan="2">أعمال<br />السنة<br />(12)</th>
                    <th rowSpan="2">مجموع الفترة<br />({LIMITS.periodMax})</th>
                    <th rowSpan="2">الحالة</th>
                  </tr>
                  <tr>
                    {CATEGORIES.map((cat) => {
                      const approvedMax = getCategoryApprovedMax(cat);
                      return (
                        <React.Fragment key={`p-hdr-${cat.id}`}>
                          {FIELDS.map((f) => (
                            <th key={`p-${cat.id}-${f.id}`}>
                              {getFieldLabel(cat.id, f)}<br /><span>({cat.max[f.id]})</span>
                            </th>
                          ))}
                          <th key={`p-${cat.id}-app`}>المعتمد<br /><span>({approvedMax})</span></th>
                        </React.Fragment>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {displayedStudents.map((st) => {
                    const { summaries, yearWork, total } = getPeriodTotals(st[activeTab]);
                    return (
                      <tr key={`p-${st.id}`}>
                        <td className="qb-p-name">{st.name}</td>
                        {CATEGORIES.map((cat) => (
                          <React.Fragment key={`p-${st.id}-${cat.id}`}>
                            {FIELDS.map((f) => <td key={f.id}>{summaries[cat.id].values[f.id]}</td>)}
                            <td className="qb-p-bold">{summaries[cat.id].approved}</td>
                          </React.Fragment>))}
                        <td className="qb-p-bold">{yearWork}</td>
                        <td className="qb-p-bold">{total}</td>
                        <td className="qb-p-bold">{total >= LIMITS.periodPass ? "ناجح" : "راسب"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {activeTab === "thirdAndFinal" && (
          <div key={activeTab} className="qb-grade-table-wrap qb-view-transition">
            <table className="qb-grade-table qb-tight-table">
              <thead>
                <tr>
                  <th className="qb-print-hide-col" rowSpan="2">إجراء</th>
                  <th className="student-name-cell" rowSpan="2">اسم الطالب</th>
                  <th rowSpan="2">مجموع <br />الفترة الأولى<span className="qb-max-sub">(من {LIMITS.periodMax})</span></th>
                  <th rowSpan="2">مجموع<br /> الفترة الثانية<span className="qb-max-sub">(من {LIMITS.periodMax})</span></th>
                  <th rowSpan="2">مجموع الفترتين<span className="qb-max-sub">(من 24)</span></th>
                  <th colSpan={5}>امتحان نهاية العام<span className="qb-max-sub">(من {LIMITS.yearFinalMax})</span></th>
                  <th className="total-cell" rowSpan="2">النهاية <br />الكبرى</th>
                  <th className="status-cell" rowSpan="2">النتيجة <br />النهائية</th>
                </tr>
                <tr>
                  {YEAR_FINAL_FIELDS.map((f) => (
                    <th key={f.id} className="grade-cell">
                      <span className="qb-single-word-title">{f.label}</span>
                      <span className="qb-max-sub">({f.max})</span>
                    </th>
                  ))}
                  <th className="grade-cell qb-approved-header">المجموع<br /> النهائي<span className="qb-max-sub">({LIMITS.yearFinalMax})</span></th>
                </tr>
              </thead>
              <tbody>
                {displayedStudents.map((st) => {
                  const res = evaluateFinalOutcome(st);
                  return (
                    <tr key={st.id}>
                      <td className="qb-print-hide-col">
                        <button type="button" className="qb-delete-btn" onClick={() => handleDeleteStudent(st.id)}>حذف</button>
                      </td>
                      <td className="student-name-cell">{st.name}</td>
                      <td>{res.p1Total}</td>
                      <td>{res.p2Total}</td>
                      <td>{res.periodsCombined}</td>
                      {YEAR_FINAL_FIELDS.map((f) => (
                        <td key={f.id} className="grade-cell">
                          <span className="qb-print-only-val">{st.yearFinal[f.id]}</span>
                          <span className="qb-screen-only-val">
                            {renderNumberInput(st.yearFinal[f.id], f.max, `${st.name} - ${f.label}`, (v) =>
                              updateStudent(st.id, (s) => ({
                                ...s,
                                yearFinal: { ...s.yearFinal, [f.id]: v === "" ? 0 : clamp(v, f.max) },
                              }))
                            )}
                          </span>
                        </td>
                      ))}
                      <td className="grade-cell qb-approved-cell">
                        <span>{res.yearFinalTotal}</span>
                        <span className="qb-sub-note">{res.meetsYearFinalCondition ? "مستوفٍ ≥ 28" : "دون 28"}</span>
                      </td>
                      <td className="total-cell"><span className="qb-total-value">{res.grandTotal}</span></td>
                      <td className="status-cell"><span className={`qb-badge ${res.isPassed ? "pass" : "fail"}`}>{res.isPassed ? "ناجح" : "راسب"}</span></td>
                    </tr>
                  );
                })}
                {!displayedStudents.length && (
                  <tr><td colSpan={12} className="qb-sheet-empty">لا توجد نتائج مطابقة للبحث أو التصنيف الحالي.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {modalStudent && (activeTab === "period1" || activeTab === "period2") && (() => {
          const p = modalStudent[activeTab];
          const { summaries, yearWork, total } = getPeriodTotals(p);

          return (
            <div
              className="qb-no-print"
              onClick={() => setModalStudentId(null)}
              style={{
                position: "fixed",
                inset: 0,
                backgroundColor: "rgba(0, 0, 0, 0.65)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 999,
                padding: 16,
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  backgroundColor: "#14261c",
                  color: "#f4f6f4",
                  border: "1px solid rgba(216, 195, 122, 0.45)",
                  borderRadius: 12,
                  width: "100%",
                  maxWidth: 780,
                  maxHeight: "88vh",
                  overflowY: "auto",
                  padding: 20,
                  boxShadow: "0 18px 45px rgba(0,0,0,0.5)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, borderBottom: "1px solid rgba(255,255,255,0.12)", paddingBottom: 12, marginBottom: 16, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: "#d8c37a" }}>
                      {modalStudent.name} — {tabTitle}
                    </div>
                    <div style={{ fontSize: 13, opacity: 0.85, marginTop: 4 }}>
                      أعمال<br /> السنة: <strong>{yearWork}</strong> / 12 — مجموع الفترة: <strong>{total}</strong> / {LIMITS.periodMax}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <button
                      type="button"
                      className="qb-secondary-btn"
                      disabled={modalIndex <= 0}
                      onClick={() => setModalStudentId(displayedStudents[modalIndex - 1].id)}
                    >
                      الطالب السابق
                    </button>
                    <button
                      type="button"
                      className="qb-secondary-btn"
                      disabled={modalIndex >= displayedStudents.length - 1}
                      onClick={() => setModalStudentId(displayedStudents[modalIndex + 1].id)}
                    >
                      الطالب التالي
                    </button>
                    <button
                      type="button"
                      className="qb-primary-btn"
                      onClick={() => setModalStudentId(null)}
                    >
                      إغلاق ✕
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: 22 }}>
                  <h3 style={{ margin: "0 0 10px", fontSize: 15.5, color: "#85e065" }}>
                    تفاصيل الأنشطة اليومية (المعتمد: {summaries.daily.approved} / {getCategoryApprovedMax(CAT_MAP.daily)})
                  </h3>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", gap: 12 }}>
                    {FIELDS.map((f) => {
                      const attempts = p.daily.attemptsByField[f.id];
                      const maxVal = CAT_MAP.daily.max[f.id];
                      const fLabel = getFieldLabel("daily", f);
                      return (
                        <div
                          key={f.id}
                          style={{
                            backgroundColor: "rgba(255,255,255,0.04)",
                            border: "1px solid rgba(255,255,255,0.1)",
                            borderRadius: 8,
                            padding: 10,
                          }}
                        >
                          <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
                            {fLabel} <small style={{ opacity: 0.75 }}>({maxVal})</small>
                          </div>

                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {attempts.map((val, idx) => (
                              <div key={idx} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <span style={{ fontSize: 11.5, opacity: 0.7, minWidth: 18 }}>#{idx + 1}</span>
                                {renderNumberInput(
                                  val,
                                  maxVal,
                                  `${modalStudent.name} - ${fLabel} - محاولة ${idx + 1}`,
                                  (v) => handlePeriodScoreChange(modalStudent.id, "daily", f.id, v, idx)
                                )}
                                {attempts.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeStudentDailyAttempt(modalStudent.id, f.id, idx)}
                                    title="حذف هذه الدرجة"
                                    style={{ background: "transparent", border: "none", color: "#ff7b7b", cursor: "pointer", fontSize: 13 }}
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>

                          <div style={{ marginTop: 8, paddingTop: 6, borderTop: "1px dashed rgba(255,255,255,0.12)", fontSize: 12.5, color: "#d8c37a" }}>
                            المتوسط: <strong>{summaries.daily.values[f.id]}</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 style={{ margin: "0 0 10px", fontSize: 15.5, color: "#85e065" }}>
                    تفاصيل التطبيقات (المعتمد: {summaries.monthly.approved} / {getCategoryApprovedMax(CAT_MAP.monthly)})
                  </h3>

                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {p.monthly.tests.map((testObj, tIdx) => (
                      <div
                        key={tIdx}
                        style={{
                          backgroundColor: "rgba(255,255,255,0.04)",
                          border: "1px solid rgba(255,255,255,0.1)",
                          borderRadius: 8,
                          padding: 10,
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 13, minWidth: 85 }}>
                          تطبيق #{tIdx + 1}
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, flex: 1 }}>
                          {FIELDS.map((f) => (
                            <label key={f.id} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12.5 }}>
                              <span>{f.label} ({CAT_MAP.monthly.max[f.id]}):</span>
                              {renderNumberInput(
                                testObj[f.id],
                                CAT_MAP.monthly.max[f.id],
                                `${modalStudent.name} - تطبيق ${tIdx + 1} - ${f.label}`,
                                (v) => handlePeriodScoreChange(modalStudent.id, "monthly", f.id, v, tIdx)
                              )}
                            </label>
                          ))}
                        </div>
                        {p.monthly.tests.length > 1 && (
                          <button
                            type="button"
                            className="qb-delete-btn"
                            onClick={() => removeStudentMonthlyTest(modalStudent.id, tIdx)}
                          >
                            حذف التطبيق
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div style={{ marginTop: 10, fontSize: 13, color: "#d8c37a", display: "flex", gap: 16, flexWrap: "wrap" }}>
                    {FIELDS.map((f) => (
                      <span key={f.id}>
                        متوسط {f.label}: <strong>{summaries.monthly.values[f.id]}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </main>
      <div className="qb-ornament-bar qb-no-print" />
    </div>
  );
}