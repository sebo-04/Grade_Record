import { useEffect, useMemo, useRef, useState } from "react";
import {
  supabase,
  DASHBOARD_STATE_TABLE,
  DASHBOARD_STATE_ROW_ID,
} from "../supabaseClient";
import "./styles.css";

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
const PERIOD_PASS_MARK = 6;
const YEAR_FINAL_MAX = 56;
const YEAR_FINAL_PASS_MARK = 28;
const FINAL_TOTAL_MAX = 80;
const FINAL_TOTAL_PASS_MARK = 40;

const PERIOD_CATEGORIES = [
  {
    id: "daily",
    label: "الأنشطة اليومية",
    isPeriodExam: false,
    max: { memorization: 7, recitation: 3, tajweed: 3, meaning: 5 },
    calcApproved: (g) => {
      const sum =
        (Number(g.memorization) || 0) +
        (Number(g.recitation) || 0) +
        (Number(g.tajweed) || 0) +
        (Number(g.meaning) || 0);
      return Number((sum / 6).toFixed(2));
    },
  },
  {
    id: "monthly",
    label: "الاختبارات الشهرية",
    isPeriodExam: false,
    max: { memorization: 7, recitation: 3, tajweed: 3, meaning: 5 },
    calcApproved: (g) => {
      const sum =
        (Number(g.memorization) || 0) +
        (Number(g.recitation) || 0) +
        (Number(g.tajweed) || 0) +
        (Number(g.meaning) || 0);
      return Number((sum / 6).toFixed(2));
    },
  },
  {
    id: "periodEnd",
    label: "امتحانات نهاية الفترة",
    isPeriodExam: true,
    max: { memorization: 14, recitation: 6, tajweed: 6, meaning: 10 },
    calcApproved: (g) => {
      const sum =
        (Number(g.memorization) || 0) +
        (Number(g.recitation) || 0) +
        (Number(g.tajweed) || 0) +
        (Number(g.meaning) || 0);
      return Number((sum / 6).toFixed(2));
    },
  },
];

const SCORE_FIELDS = [
  { id: "memorization", label: "حفظ" },
  { id: "recitation", label: "تلاوة" },
  { id: "tajweed", label: "تجويد" },
  { id: "meaning", label: "معنى" },
];

// حقول امتحان نهاية العام (من 56)
const YEAR_FINAL_FIELDS = [
  { id: "memorization", label: "حفظ", max: 20 },
  { id: "recitation", label: "تلاوة", max: 10 },
  { id: "tajweed", label: "تجويد", max: 10 },
  { id: "meaning", label: "معنى", max: 16 },
];

const createEmptyPeriodCategory = (categoryId) => {
  const rule = PERIOD_CATEGORIES.find((c) => c.id === categoryId);
  const base = { memorization: 0, recitation: 0, tajweed: 0, meaning: 0, approved: 0 };
  base.approved = rule ? rule.calcApproved(base) : 0;
  return base;
};

const createEmptyPeriod = () =>
  Object.fromEntries(PERIOD_CATEGORIES.map(({ id }) => [id, createEmptyPeriodCategory(id)]));

const createEmptyYearFinal = () => ({
  memorization: 0,
  recitation: 0,
  tajweed: 0,
  meaning: 0,
});

const buildNewStudentObject = (name) => ({
  id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  name: name.trim(),
  period1: createEmptyPeriod(),
  period2: createEmptyPeriod(),
  yearFinal: createEmptyYearFinal(),
});

const normalizePeriodCategory = (categoryId, rawCat = {}) => {
  const rule = PERIOD_CATEGORIES.find((c) => c.id === categoryId);
  if (!rule) return createEmptyPeriodCategory(categoryId);

  const memorization = Math.max(
    0,
    Math.min(rule.max.memorization, Number(rawCat.memorization) || 0)
  );
  const recitation = Math.max(0, Math.min(rule.max.recitation, Number(rawCat.recitation) || 0));
  const tajweed = Math.max(0, Math.min(rule.max.tajweed, Number(rawCat.tajweed) || 0));
  const meaning = Math.max(0, Math.min(rule.max.meaning, Number(rawCat.meaning) || 0));
  const approved = rule.calcApproved({ memorization, recitation, tajweed, meaning });

  return { memorization, recitation, tajweed, meaning, approved };
};

const normalizePeriod = (rawPeriod) => {
  if (!rawPeriod || typeof rawPeriod !== "object") {
    return createEmptyPeriod();
  }
  const source = {
    daily: rawPeriod.daily,
    monthly: rawPeriod.monthly || rawPeriod.average || rawPeriod.quizzes,
    periodEnd: rawPeriod.periodEnd || rawPeriod.final || rawPeriod.periodExam,
  };
  return Object.fromEntries(
    PERIOD_CATEGORIES.map(({ id }) => [id, normalizePeriodCategory(id, source[id])])
  );
};

const normalizeYearFinal = (rawFinal = {}) =>
  Object.fromEntries(
    YEAR_FINAL_FIELDS.map(({ id, max }) => [
      id,
      Math.max(0, Math.min(max, Number(rawFinal?.[id]) || 0)),
    ])
  );

const normalizeStudent = (student) => ({
  ...student,
  period1: normalizePeriod(student.period1),
  period2: normalizePeriod(student.period2),
  yearFinal: normalizeYearFinal(student.yearFinal),
});

// مجموع الفترة = مجموع "المعتمد" للبنود الثلاثة (من 12)
const getPeriodTotal = (period) => {
  const norm = normalizePeriod(period);
  const sum = PERIOD_CATEGORIES.reduce(
    (total, { id }) => total + (Number(norm[id]?.approved) || 0),
    0
  );
  return Number(sum.toFixed(2));
};

// مجموع امتحان نهاية العام (من 56)
const getYearFinalTotal = (yearFinal) => {
  const norm = normalizeYearFinal(yearFinal);
  const sum = YEAR_FINAL_FIELDS.reduce((acc, { id }) => acc + (Number(norm[id]) || 0), 0);
  return Number(sum.toFixed(2));
};

// تقييم النهاية الكبرى والنتيجة النهائية (من 80)
const evaluateFinalOutcome = (student) => {
  const norm = normalizeStudent(student);
  const p1Total = getPeriodTotal(norm.period1);
  const p2Total = getPeriodTotal(norm.period2);
  const periodsCombined = Number((p1Total + p2Total).toFixed(2)); // من 24
  const yearFinalTotal = getYearFinalTotal(norm.yearFinal); // من 56
  const grandTotal = Number((periodsCombined + yearFinalTotal).toFixed(2)); // من 80

  const meetsYearFinalCondition = yearFinalTotal >= YEAR_FINAL_PASS_MARK; // >= 28 من 56
  const meetsGrandTotalCondition = grandTotal >= FINAL_TOTAL_PASS_MARK; // >= 40 من 80
  const isPassed = meetsYearFinalCondition && meetsGrandTotalCondition;

  return {
    p1Total,
    p2Total,
    periodsCombined,
    yearFinalTotal,
    grandTotal,
    meetsYearFinalCondition,
    meetsGrandTotalCondition,
    isPassed,
  };
};

const normalizeDatabasePayload = (rawPayload) => {
  if (!rawPayload || typeof rawPayload !== "object") return null;
  const copy = { ...rawPayload };
  Object.values(copy).forEach((school) => {
    if (!school || typeof school !== "object") return;
    Object.values(school).forEach((grade) => {
      if (!grade || typeof grade !== "object") return;
      grade.sections = (grade.sections || []).map((section) => ({
        ...section,
        students: (section.students || []).map(normalizeStudent),
      }));
    });
  });
  return copy;
};

const IslamicBadgeIcon = () => (
  <svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <rect x="7" y="7" width="22" height="22" rx="2" stroke="#d8c37a" strokeWidth="1.6" />
    <rect
      x="18"
      y="2.5"
      width="22"
      height="22"
      rx="2"
      transform="rotate(45 18 2.5)"
      stroke="#d8c37a"
      strokeWidth="1.6"
    />
    <circle cx="18" cy="18" r="5" stroke="#85e065" strokeWidth="1.5" />
  </svg>
);

export default function GradeSheet3({ schoolId, gradeId, sectionId, navigate }) {
  const [db, setDb] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const isHydratedRef = useRef(false);

  const [activeTab, setActiveTab] = useState("period1"); // "period1" | "period2" | "thirdAndFinal"
  const [newStudentName, setNewStudentName] = useState("");
  const [isRosterOpen, setIsRosterOpen] = useState(false);
  const [rosterNamesText, setRosterNamesText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // "all" | "passed" | "failed"

  useEffect(() => {
    let isMounted = true;

    const loadRemoteState = async () => {
      setIsLoading(true);
      setSyncError("");

      const { data, error } = await supabase
        .from(DASHBOARD_STATE_TABLE)
        .select("payload")
        .eq("id", DASHBOARD_STATE_ROW_ID)
        .maybeSingle();

      if (!isMounted) return;

      if (error) {
        setSyncError("تعذر تحميل البيانات من قاعدة البيانات السحابية.");
        isHydratedRef.current = true;
        setIsLoading(false);
        return;
      }

      if (data?.payload && Object.keys(data.payload).length > 0) {
        setDb(normalizeDatabasePayload(data.payload));
      } else {
        setDb(null);
      }

      isHydratedRef.current = true;
      setIsLoading(false);
    };

    loadRemoteState();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isHydratedRef.current || isLoading || !db) return;

    const persistState = async () => {
      const { error } = await supabase.from(DASHBOARD_STATE_TABLE).upsert(
        {
          id: DASHBOARD_STATE_ROW_ID,
          payload: db,
        },
        { onConflict: "id" }
      );

      if (error) {
        setSyncError("حدث خطأ أثناء حفظ الدرجات في قاعدة البيانات.");
      } else {
        setSyncError("");
      }
    };

    persistState();
  }, [db, isLoading]);

  const currentSchoolObj = SCHOOLS.find((school) => school.id === schoolId);
  const currentSchoolName =
    db?.schoolNames?.[schoolId] || currentSchoolObj?.label || "";
  const currentGradeObj = GRADES.find((grade) => grade.id === gradeId);
  const activeSection =
    db?.[schoolId]?.[gradeId]?.sections?.find((section) => section.id === sectionId) || null;

  const sortedAllStudents = useMemo(() => {
    const rawList = (activeSection?.students || []).map(normalizeStudent);
    return [...rawList].sort((a, b) =>
      (a.name || "").trim().localeCompare((b.name || "").trim(), "ar", {
        sensitivity: "base",
      })
    );
  }, [activeSection?.students]);

  const buildRosterTextFromStudents = (studentsList) =>
    studentsList.map((st) => (st.name || "").trim()).filter(Boolean).join("\n");

  const handleToggleRoster = () => {
    setRosterNamesText(buildRosterTextFromStudents(sortedAllStudents));
    setIsRosterOpen((prev) => !prev);
  };

  const handleCancelRosterChanges = () => {
    setRosterNamesText(buildRosterTextFromStudents(sortedAllStudents));
    setIsRosterOpen(false);
  };

  const updateSection = (updater) => {
    setDb((previous) => {
      if (!previous?.[schoolId]?.[gradeId]) return previous;
      const sections = previous[schoolId][gradeId].sections.map((section) =>
        section.id === sectionId ? updater(section) : section
      );
      return {
        ...previous,
        [schoolId]: {
          ...previous[schoolId],
          [gradeId]: { ...previous[schoolId][gradeId], sections },
        },
      };
    });
  };

  // إضافة الطالب وتظهر بياناته في الفترة الأولى والثانية والفترة الثالثة والنتيجة النهائية
  const handleAddStudent = (event) => {
    event.preventDefault();
    const name = newStudentName.trim();
    if (!name || !activeSection) return;

    const student = normalizeStudent(buildNewStudentObject(name));
    updateSection((section) => ({ ...section, students: [...section.students, student] }));
    setNewStudentName("");
  };

  const handleSaveRosterChanges = (event) => {
    event.preventDefault();
    if (!activeSection) return;

    const desiredNames = rosterNamesText
      .split(/\r?\n|,|،|;/)
      .map((item) => item.trim())
      .filter(Boolean);

    updateSection((section) => {
      const currentStudents = (section.students || []).map(normalizeStudent);
      const remainingPool = [...currentStudents];
      const nextStudents = [];

      desiredNames.forEach((targetName, idx) => {
        const matchedIndex = remainingPool.findIndex(
          (st) => (st.name || "").trim() === targetName
        );
        if (matchedIndex !== -1) {
          const [matchedStudent] = remainingPool.splice(matchedIndex, 1);
          nextStudents.push(matchedStudent);
        } else {
          nextStudents.push(
            normalizeStudent({
              ...buildNewStudentObject(targetName),
              id: `stu_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
            })
          );
        }
      });

      return {
        ...section,
        students: nextStudents,
      };
    });

    setIsRosterOpen(false);
  };

  const handleUpdatePeriodScore = (studentId, periodKey, categoryId, fieldId, value) => {
    const rule = PERIOD_CATEGORIES.find((c) => c.id === categoryId);
    const maxAllowed = rule?.max?.[fieldId] ?? 100;
    const numericValue = value === "" ? 0 : Math.max(0, Math.min(maxAllowed, Number(value) || 0));

    updateSection((section) => ({
      ...section,
      students: section.students.map((rawStudent) => {
        if (rawStudent.id !== studentId) return rawStudent;
        const student = normalizeStudent(rawStudent);
        const updatedCat = normalizePeriodCategory(categoryId, {
          ...student[periodKey][categoryId],
          [fieldId]: numericValue,
        });
        return {
          ...student,
          [periodKey]: {
            ...student[periodKey],
            [categoryId]: updatedCat,
          },
        };
      }),
    }));
  };

  const handleUpdateYearFinalScore = (studentId, fieldId, value) => {
    const rule = YEAR_FINAL_FIELDS.find((f) => f.id === fieldId);
    const maxAllowed = rule ? rule.max : YEAR_FINAL_MAX;
    const numericValue = value === "" ? 0 : Math.max(0, Math.min(maxAllowed, Number(value) || 0));

    updateSection((section) => ({
      ...section,
      students: section.students.map((rawStudent) => {
        if (rawStudent.id !== studentId) return rawStudent;
        const student = normalizeStudent(rawStudent);
        return {
          ...student,
          yearFinal: {
            ...student.yearFinal,
            [fieldId]: numericValue,
          },
        };
      }),
    }));
  };

  const handleDeleteStudent = (studentId) => {
    if (!window.confirm("هل تريد حذف هذا الطالب من الشعبة؟")) return;
    updateSection((section) => ({
      ...section,
      students: section.students.filter((student) => student.id !== studentId),
    }));
  };

  const getTabTitle = () => {
    if (activeTab === "period1") return "الفترة الأولى";
    if (activeTab === "period2") return "الفترة الثانية";
    return "الفترة الثالثة والنتيجة النهائية";
  };

  const handleDownloadPDF = () => {
    const originalTitle = document.title;
    document.title = `${currentGradeObj?.label || ""} - ${activeSection?.name || ""} (${getTabTitle()})`;
    window.print();
    setTimeout(() => {
      document.title = originalTitle;
    }, 300);
  };

  // ترتيب أبجدي + بحث بالاسم + تصنيف (كل الطلاب / الناجحين / الراسبين)
  const displayedStudents = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return sortedAllStudents.filter((student) => {
      const matchesName =
        !normalizedQuery || (student.name || "").toLowerCase().includes(normalizedQuery);

      if (!matchesName) return false;
      if (statusFilter === "all") return true;

      if (activeTab === "period1" || activeTab === "period2") {
        const passedPeriod = getPeriodTotal(student[activeTab]) >= PERIOD_PASS_MARK;
        return statusFilter === "passed" ? passedPeriod : !passedPeriod;
      }

      const outcome = evaluateFinalOutcome(student);
      return statusFilter === "passed" ? outcome.isPassed : !outcome.isPassed;
    });
  }, [sortedAllStudents, searchQuery, statusFilter, activeTab]);

  if (isLoading) {
    return (
      <div lang="ar" dir="rtl" translate="no" className="qb-app notranslate">
        <header className="qb-header">
          <div className="qb-header-brand">
            <IslamicBadgeIcon />
            <h1 className="qb-main-title">دفتر درجات القرآن الكريم</h1>
          </div>
          <button className="qb-back-btn" onClick={() => navigate("/")}>
            العودة للصفحة الرئيسية
          </button>
        </header>
        <main className="qb-container">
          <div className="qb-sheet-banner">جاري تحميل بيانات الشعبة من قاعدة البيانات...</div>
        </main>
      </div>
    );
  }

  if (!db || !currentSchoolObj || !currentGradeObj || !activeSection) {
    return (
      <div lang="ar" dir="rtl" translate="no" className="qb-app notranslate">
        <header className="qb-header">
          <div className="qb-header-brand">
            <IslamicBadgeIcon />
            <h1 className="qb-main-title">دفتر درجات القرآن الكريم</h1>
          </div>
          <button className="qb-back-btn" onClick={() => navigate("/")}>
            العودة للصفحة الرئيسية
          </button>
        </header>
        <main className="qb-container">
          <div className="qb-sheet-banner">
            {syncError || "لم يتم العثور على الشعبة المطلوبة."}
          </div>
        </main>
      </div>
    );
  }

  const allPeriodSubColumns = [
    ...SCORE_FIELDS.map((f) => ({ id: f.id, label: f.label, isApproved: false })),
    { id: "approved", label: "المعتمد", isApproved: true },
  ];

  return (
    <div lang="ar" dir="rtl" translate="no" className="qb-app notranslate">
      <style>{`
        .qb-term-switcher {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
          margin-bottom: 14px;
        }
        .qb-term-btn {
          padding: 9px 20px;
          border-radius: 10px;
          font-size: 14px;
          font-weight: 800;
          border: 1px solid rgba(162, 206, 148, 0.5);
          background: rgba(23, 47, 30, 0.78);
          color: #dde9d9;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .qb-term-btn:hover {
          border-color: #8ce368;
          color: #ffffff;
        }
        .qb-term-btn.active {
          background: linear-gradient(180deg, #74d652 0%, #58b83a 100%);
          border-color: #9ef27e;
          color: #0e2412;
          box-shadow: 0 0 16px rgba(116, 214, 82, 0.35);
        }
        .qb-filter-toolbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 16px;
          background: rgba(20, 42, 27, 0.72);
          border: 1px solid rgba(162, 206, 148, 0.35);
          border-radius: 12px;
          padding: 10px 14px;
        }
        .qb-search-input {
          min-width: 240px;
          flex: 1;
          max-width: 360px;
          padding: 8px 12px;
          border-radius: 8px;
          border: 1px solid rgba(162, 206, 148, 0.45);
          background: rgba(12, 27, 17, 0.85);
          color: #ffffff;
          font-size: 13px;
        }
        .qb-status-filter-group {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }
        .qb-filter-select {
          padding: 8px 12px;
          border-radius: 8px;
          border: 1px solid rgba(162, 206, 148, 0.45);
          background: rgba(12, 27, 17, 0.92);
          color: #ffffff;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .qb-roster-drawer {
          background: rgba(16, 36, 22, 0.9);
          border: 1px solid rgba(162, 206, 148, 0.45);
          border-radius: 12px;
          padding: 16px;
          margin-bottom: 16px;
        }
        .qb-bulk-textarea {
          width: 100%;
          min-height: 180px;
          padding: 10px 12px;
          border-radius: 8px;
          border: 1px solid rgba(162, 206, 148, 0.45);
          background: rgba(11, 25, 15, 0.9);
          color: #ffffff;
          font-size: 13.5px;
          line-height: 1.65;
          resize: vertical;
        }
        .qb-roster-actions {
          margin-top: 10px;
          display: flex;
          gap: 10px;
          align-items: center;
        }
        .qb-grade-table th,
        .qb-grade-table td {
          white-space: normal;
          overflow-wrap: break-word;
          word-break: break-word;
          line-height: 1.35;
        }
        .qb-grade-table th {
          font-size: 11.5px;
          padding: 6px 4px;
        }
        .qb-grade-table .grade-cell {
          min-width: 46px;
          padding: 5px 3px;
        }
        .qb-max-sub {
          display: block;
          font-size: 9.5px;
          font-weight: 700;
          opacity: 0.82;
          margin-top: 2px;
          line-height: 1.1;
        }
        .qb-sub-note {
          display: block;
          font-size: 10.5px;
          font-weight: 700;
          opacity: 0.85;
          margin-top: 2px;
        }

        @media print {
          .qb-no-print {
            display: none !important;
          }
          .qb-app,
          .qb-container,
          .qb-sheet-page,
          .qb-grade-table-wrap,
          .qb-grade-table,
          .qb-grade-table th,
          .qb-grade-table td,
          .qb-grade-table input,
          .qb-badge,
          .qb-total-value,
          .qb-sheet-school-info,
          .qb-sheet-school-path,
          .qb-student-count {
            background: #ffffff !important;
            background-image: none !important;
            color: #000000 !important;
            box-shadow: none !important;
            text-shadow: none !important;
            border-color: #000000 !important;
          }
          .qb-print-only-header {
            display: block !important;
            color: #000000 !important;
            margin-bottom: 12px;
            font-weight: 800;
            font-size: 16px;
          }
          .qb-print-hide-col {
            display: none !important;
          }
          .qb-grade-table-wrap {
            overflow: visible !important;
            border: 1px solid #000000 !important;
          }
          .qb-grade-table {
            border-collapse: collapse !important;
            width: 100% !important;
          }
          .qb-grade-table th,
          .qb-grade-table td {
            border: 1px solid #000000 !important;
            padding: 4px 5px !important;
            font-size: 10.5px !important;
          }
          .qb-max-sub {
            font-size: 8.5px !important;
          }
          .qb-grade-input {
            border: none !important;
            width: 36px !important;
            padding: 0 !important;
            text-align: center !important;
            font-weight: 700 !important;
          }
        }
        .qb-print-only-header {
          display: none;
        }
      `}</style>

      <header className="qb-header qb-no-print">
        <div className="qb-header-brand">
          <IslamicBadgeIcon />
          <h1 className="qb-main-title">
            دفتر درجات القرآن الكريم - {getTabTitle()}
          </h1>
        </div>
        <div className="qb-school-tabs">
          <button type="button" onClick={() => navigate("/")} className="qb-back-btn">
            « العودة للصفحة الرئيسية
          </button>
        </div>
      </header>

      <div className="qb-ornament-bar qb-no-print" />

      <main className="qb-container qb-sheet-page">
        {syncError && (
          <div className="qb-sheet-banner qb-no-print" style={{ marginBottom: "14px" }}>
            {syncError}
          </div>
        )}

        {/* ترويسة الطباعة: الصف والشعبة فقط بدون اسم المدرسة */}
        <div className="qb-print-only-header">
          {currentGradeObj?.label} - {activeSection?.name} ({getTabTitle()})
        </div>

        <div className="qb-sheet-topline qb-no-print">
          <div className="qb-sheet-school-info">
            معلومات الشعبة — {getTabTitle()}
            <div className="qb-sheet-school-path">
              {currentSchoolName} ← {currentGradeObj?.label} ← {activeSection?.name}
            </div>
            <div className="qb-student-count">
              عدد الطلاب المعروضين: {displayedStudents.length} / {activeSection?.students?.length || 0}
            </div>
          </div>
          <div className="qb-sheet-actions">
            <button type="button" className="qb-pdf-btn" onClick={handleDownloadPDF}>
              حفظ نسخة {getTabTitle()} (PDF) ▣
            </button>
          </div>
        </div>

        {/* أزرار التنقل بين الفترة الأولى، الفترة الثانية، والفترة الثالثة والنتيجة النهائية */}
        <div className="qb-term-switcher qb-no-print">
          <button
            type="button"
            onClick={() => setActiveTab("period1")}
            className={`qb-term-btn ${activeTab === "period1" ? "active" : ""}`}
          >
            الفترة الأولى
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("period2")}
            className={`qb-term-btn ${activeTab === "period2" ? "active" : ""}`}
          >
            الفترة الثانية
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("thirdAndFinal")}
            className={`qb-term-btn ${activeTab === "thirdAndFinal" ? "active" : ""}`}
          >
            الفترة الثالثة والنتيجة النهائية
          </button>
        </div>

        {/* إضافة طالب وإدارة قائمة أسماء الشعبة */}
        <form onSubmit={handleAddStudent} className="qb-add-student-row qb-no-print">
          <input
            type="text"
            value={newStudentName}
            onChange={(e) => setNewStudentName(e.target.value)}
            placeholder="اسم الطالب..."
            className="qb-input"
            aria-label="اسم الطالب"
          />
          <button type="submit" className="qb-primary-btn">
            + إضافة طالب
          </button>
          <button
            type="button"
            onClick={handleToggleRoster}
            className="qb-secondary-btn"
          >
            قائمة أسماء الشعبة ({sortedAllStudents.length})
          </button>
        </form>

        {isRosterOpen && (
          <form onSubmit={handleSaveRosterChanges} className="qb-roster-drawer qb-no-print">
            <label
              htmlFor="qb-bulk-students-3-input"
              style={{ display: "block", fontSize: "13.5px", fontWeight: 700, marginBottom: "8px" }}
            >
              أسماء طلاب الشعبة (اسم في كل سطر أو مفصول بفاصلة — أضف اسماً أو احذف اسماً ثم اضغط حفظ):
            </label>
            <textarea
              id="qb-bulk-students-3-input"
              value={rosterNamesText}
              onChange={(e) => setRosterNamesText(e.target.value)}
              placeholder={"أحمد محمد\nمحمود علي\nسالم إبراهيم"}
              className="qb-bulk-textarea"
            />
            <div className="qb-roster-actions">
              <button type="submit" className="qb-primary-btn">
                حفظ
              </button>
              <button
                type="button"
                onClick={handleCancelRosterChanges}
                className="qb-secondary-btn"
              >
                إلغاء
              </button>
            </div>
          </form>
        )}

        {/* شريط البحث بالاسم والتصنيف حسب الحالة */}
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
            <label htmlFor="qb-status-select" style={{ fontSize: "13px", fontWeight: 700 }}>
              تصنيف الجدول:
            </label>
            <select
              id="qb-status-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="qb-filter-select"
            >
              <option value="all">كل الطلاب</option>
              <option value="passed">الطلاب الناجحين</option>
              <option value="failed">الطلاب الراسبين</option>
            </select>
          </div>
        </div>

        {(activeTab === "period1" || activeTab === "period2") && (
          <div key={activeTab} className="qb-grade-table-wrap qb-view-transition">
            <table className="qb-grade-table">
              <thead>
                <tr>
                  <th className="student-name-cell" rowSpan="2">
                    اسم الطالب
                  </th>
                  {PERIOD_CATEGORIES.map((category) => (
                    <th key={category.id} colSpan={allPeriodSubColumns.length}>
                      {category.label}
                    </th>
                  ))}
                  <th className="total-cell" rowSpan="2">
                    مجموع الفترة
                    <span className="qb-max-sub">(من 12)</span>
                  </th>
                  <th className="status-cell" rowSpan="2">
                    الحالة
                  </th>
                  <th className="qb-print-hide-col" rowSpan="2">
                    إجراء
                  </th>
                </tr>
                <tr>
                  {PERIOD_CATEGORIES.map((category) =>
                    allPeriodSubColumns.map((col) => {
                      const maxVal = !col.isApproved ? category.max?.[col.id] : null;
                      return (
                        <th
                          key={`${category.id}-${col.id}`}
                          className={`grade-cell ${col.isApproved ? "qb-approved-header" : ""}`}
                        >
                          {col.label}
                          {maxVal !== null && maxVal !== undefined && (
                            <>
                              <br />
                              <span className="qb-max-sub">({maxVal})</span>
                            </>
                          )}
                        </th>
                      );
                    })
                  )}
                </tr>
              </thead>
              <tbody>
                {displayedStudents.map((student) => {
                  const periodData = student[activeTab];
                  const periodTotal = getPeriodTotal(periodData);
                  const passed = periodTotal >= PERIOD_PASS_MARK;

                  return (
                    <tr key={student.id}>
                      <td className="student-name-cell">{student.name}</td>
                      {PERIOD_CATEGORIES.map((category) =>
                        allPeriodSubColumns.map((col) => {
                          const catData = periodData[category.id];
                          if (col.isApproved) {
                            return (
                              <td
                                key={`${student.id}-${category.id}-approved`}
                                className="grade-cell qb-approved-cell"
                              >
                                {catData.approved}
                              </td>
                            );
                          }
                          const maxAllowed = category.max?.[col.id] ?? 100;
                          return (
                            <td key={`${student.id}-${category.id}-${col.id}`} className="grade-cell">
                              <input
                                type="number"
                                min="0"
                                max={maxAllowed}
                                step="any"
                                value={catData[col.id] ?? 0}
                                onChange={(e) =>
                                  handleUpdatePeriodScore(
                                    student.id,
                                    activeTab,
                                    category.id,
                                    col.id,
                                    e.target.value
                                  )
                                }
                                className="qb-grade-input"
                                aria-label={`${student.name} - ${category.label} - ${col.label}`}
                              />
                            </td>
                          );
                        })
                      )}
                      <td className="total-cell">
                        <span className="qb-total-value">{periodTotal}</span>
                      </td>
                      <td className="status-cell">
                        <span className={`qb-badge ${passed ? "pass" : "fail"}`}>
                          {passed ? "ناجح" : "راسب"}
                        </span>
                      </td>
                      <td className="qb-print-hide-col">
                        <button
                          type="button"
                          className="qb-delete-btn"
                          onClick={() => handleDeleteStudent(student.id)}
                        >
                          حذف
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {displayedStudents.length === 0 && (
                  <tr>
                    <td
                      colSpan={PERIOD_CATEGORIES.length * allPeriodSubColumns.length + 4}
                      className="qb-sheet-empty"
                    >
                      لا توجد نتائج مطابقة للبحث أو التصنيف الحالي.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === "thirdAndFinal" && (
          <div key={activeTab} className="qb-grade-table-wrap qb-view-transition">
            <table className="qb-grade-table">
              <thead>
                <tr>
                  <th className="student-name-cell" rowSpan="2">
                    اسم الطالب
                  </th>
                  <th rowSpan="2">
                    مجموع
                    <br />
                    الفترة الأولى
                    <span className="qb-max-sub">(من 12)</span>
                  </th>
                  <th rowSpan="2">
                    مجموع
                    <br />
                    الفترة الثانية
                    <span className="qb-max-sub">(من 12)</span>
                  </th>
                  <th rowSpan="2">
                    مجموع الفترتين
                    <span className="qb-max-sub">(من 24)</span>
                  </th>
                  <th colSpan={YEAR_FINAL_FIELDS.length + 1}>
                    امتحان نهاية العام
                    <span className="qb-max-sub">(من {YEAR_FINAL_MAX})</span>
                  </th>
                  <th className="total-cell" rowSpan="2">
                    النهاية
                    <br />
                    الكبرى
                  </th>
                  <th className="status-cell" rowSpan="2">
                    النتيجة
                    <br />
                    النهائية
                  </th>
                  <th className="qb-print-hide-col" rowSpan="2">
                    إجراء
                  </th>
                </tr>
                <tr>
                  {YEAR_FINAL_FIELDS.map((field) => (
                    <th key={field.id} className="grade-cell">
                      {field.label}
                      <br />
                      <span className="qb-max-sub">({field.max})</span>
                    </th>
                  ))}
                  <th className="grade-cell qb-approved-header">
                    المجموع النهائي
                    <br />
                    <span className="qb-max-sub">({YEAR_FINAL_MAX})</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {displayedStudents.map((student) => {
                  const outcome = evaluateFinalOutcome(student);

                  return (
                    <tr key={student.id}>
                      <td className="student-name-cell">{student.name}</td>
                      <td>{outcome.p1Total}</td>
                      <td>{outcome.p2Total}</td>
                      <td>{outcome.periodsCombined}</td>
                      {YEAR_FINAL_FIELDS.map((field) => (
                        <td key={`${student.id}-yf-${field.id}`} className="grade-cell">
                          <input
                            type="number"
                            min="0"
                            max={field.max}
                            step="any"
                            value={student.yearFinal[field.id] ?? 0}
                            onChange={(e) =>
                              handleUpdateYearFinalScore(student.id, field.id, e.target.value)
                            }
                            className="qb-grade-input"
                            aria-label={`${student.name} - نهاية العام - ${field.label}`}
                          />
                        </td>
                      ))}
                      <td className="grade-cell qb-approved-cell">
                        <span>{outcome.yearFinalTotal}</span>
                        <span className="qb-sub-note">
                          {outcome.meetsYearFinalCondition ? "مستوفٍ ≥ 28" : "دون 28"}
                        </span>
                      </td>
                      <td className="total-cell">
                        <span className="qb-total-value">{outcome.grandTotal}</span>
                      </td>
                      <td className="status-cell">
                        <span className={`qb-badge ${outcome.isPassed ? "pass" : "fail"}`}>
                          {outcome.isPassed ? "ناجح" : "راسب"}
                        </span>
                      </td>
                      <td className="qb-print-hide-col">
                        <button
                          type="button"
                          className="qb-delete-btn"
                          onClick={() => handleDeleteStudent(student.id)}
                        >
                          حذف
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {displayedStudents.length === 0 && (
                  <tr>
                    <td colSpan={YEAR_FINAL_FIELDS.length + 8} className="qb-sheet-empty">
                      لا توجد نتائج مطابقة للبحث أو التصنيف الحالي.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>
      <div className="qb-ornament-bar qb-no-print" />
    </div>
  );
}