import { useEffect, useMemo, useRef, useState } from "react";
import {
  supabase,
  DASHBOARD_STATE_TABLE,
  DASHBOARD_STATE_ROW_ID,
} from "../supabaseClient";
import "./styles.css";

const TERM_PASS_MARK = 20;
const FINAL_MAX_SCORE = 80;
const FINAL_TOTAL_PASS_MARK = 40;
const FINALS_COMBINED_MAX = 48;
const FINALS_COMBINED_PASS_MARK = 19.2; // 40% من 48

const RETAKE_MAX_SCORE = 48;
const RETAKE_PASS_MARK = 24;
const RETAKE_FIELDS = [
  { id: "memorization", label: "حفظ", max: 20 },
  { id: "recitation", label: "تلاوة", max: 8 },
  { id: "tajweed", label: "تجويد", max: 8 },
  { id: "meaning", label: "معنى", max: 12 },
];

const SCHOOLS = [
  { id: "school_1", label: "المدرسة الاولى" },
  { id: "school_2", label: "المدرسة الثانية" },
];

const GRADES = [
  { id: "g1", label: "اولى ثانوي" },
  { id: "g2_sci", label: "ثاني ثانوي-ع" },
  { id: "g2_lit", label: "ثاني ثانوي-أ" },
  { id: "g3_sci", label: "ثالث ثانوي-ع" },
  { id: "g3_lit", label: "ثالث ثانوي-أ" },
];

const GRADE_CATEGORIES = [
  { id: "daily", label: "الأنشطة اليومية" },
  { id: "average", label: "متوسط التطبيقات" },
  { id: "midterm", label: "امتحان منتصف الفصل" },
  { id: "final", label: "امتحان نهاية الفصل" },
];

const SCORE_FIELDS = [
  { id: "memorization", label: "حفظ" },
  { id: "recitation", label: "تلاوة" },
  { id: "tajweed", label: "تجويد" },
  { id: "meaning", label: "معنى" },
];

const CATEGORY_RULES = {
  daily: {
    max: { memorization: 10, recitation: 4, tajweed: 4, meaning: 6 },
    calcApproved: (g) => {
      const sum =
        (Number(g.memorization) || 0) +
        (Number(g.recitation) || 0) +
        (Number(g.tajweed) || 0) +
        (Number(g.meaning) || 0);
      return Number((sum / 6).toFixed(2));
    },
  },
  average: {
    max: { memorization: 10, recitation: 4, tajweed: 4, meaning: 6 },
    calcApproved: (g) => {
      const sum =
        (Number(g.memorization) || 0) +
        (Number(g.recitation) || 0) +
        (Number(g.tajweed) || 0) +
        (Number(g.meaning) || 0);
      return Number((sum / 6).toFixed(2));
    },
  },
  midterm: {
    max: { memorization: 8, recitation: 3, tajweed: 2, meaning: 3 },
    calcApproved: (g) => {
      const sum =
        (Number(g.memorization) || 0) +
        (Number(g.recitation) || 0) +
        (Number(g.tajweed) || 0) +
        (Number(g.meaning) || 0);
      return Number((sum / 2).toFixed(2));
    },
  },
  final: {
    max: { memorization: 10, recitation: 4, tajweed: 4, meaning: 6 },
    calcApproved: (g) => {
      const sum =
        (Number(g.memorization) || 0) +
        (Number(g.recitation) || 0) +
        (Number(g.tajweed) || 0) +
        (Number(g.meaning) || 0);
      return Number(sum.toFixed(2));
    },
  },
};

const createEmptyCategory = (categoryId) => {
  const obj = { memorization: 0, recitation: 0, tajweed: 0, meaning: 0, approved: 0 };
  obj.approved = CATEGORY_RULES[categoryId].calcApproved(obj);
  return obj;
};

const createEmptyTermGrades = () =>
  Object.fromEntries(GRADE_CATEGORIES.map(({ id }) => [id, createEmptyCategory(id)]));

const createEmptyRetake = () => ({
  memorization: 0,
  recitation: 0,
  tajweed: 0,
  meaning: 0,
});

const buildNewStudentObject = (name) => ({
  id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  name: name.trim(),
  term1: createEmptyTermGrades(),
  term2: createEmptyTermGrades(),
  retake: createEmptyRetake(),
});

const normalizeCategory = (categoryId, rawCat = {}) => {
  const rules = CATEGORY_RULES[categoryId];
  const memorization = Math.max(0, Math.min(rules.max.memorization, Number(rawCat.memorization) || 0));
  const recitation = Math.max(0, Math.min(rules.max.recitation, Number(rawCat.recitation) || 0));
  const tajweed = Math.max(0, Math.min(rules.max.tajweed, Number(rawCat.tajweed) || 0));
  const meaning = Math.max(0, Math.min(rules.max.meaning, Number(rawCat.meaning) || 0));
  const approved = rules.calcApproved({ memorization, recitation, tajweed, meaning });
  return { memorization, recitation, tajweed, meaning, approved };
};

const normalizeTermGrades = (rawTermGrades, fallbackFinalScore = 0) => {
  if (!rawTermGrades || typeof rawTermGrades !== "object") {
    const empty = createEmptyTermGrades();
    if (fallbackFinalScore > 0) {
      empty.final = normalizeCategory("final", { memorization: fallbackFinalScore });
    }
    return empty;
  }
  return Object.fromEntries(
    GRADE_CATEGORIES.map(({ id }) => [id, normalizeCategory(id, rawTermGrades[id])])
  );
};

const normalizeRetake = (rawRetake = {}) =>
  Object.fromEntries(
    RETAKE_FIELDS.map(({ id, max }) => [
      id,
      Math.max(0, Math.min(max, Number(rawRetake[id]) || 0)),
    ])
  );

const normalizeStudent = (student) => {
  const term1 = normalizeTermGrades(
    student.term1 || student.grades,
    !student.term1 && !student.grades ? Number(student.score) || 0 : 0
  );
  const term2 = normalizeTermGrades(student.term2, 0);
  const retake = normalizeRetake(student.retake);
  return {
    ...student,
    term1,
    term2,
    retake,
  };
};

const getTermTotal = (termGrades) => {
  const sum = GRADE_CATEGORIES.reduce(
    (total, category) => total + (Number(termGrades?.[category.id]?.approved) || 0),
    0
  );
  return Number(sum.toFixed(2));
};

const getFinalExamRawSum = (termGrades) => {
  const f = termGrades?.final || {};
  const sum =
    (Number(f.memorization) || 0) +
    (Number(f.recitation) || 0) +
    (Number(f.tajweed) || 0) +
    (Number(f.meaning) || 0);
  return Number(sum.toFixed(2));
};

const getRetakeTotal = (retake) => {
  const sum = RETAKE_FIELDS.reduce((acc, f) => acc + (Number(retake?.[f.id]) || 0), 0);
  return Number(sum.toFixed(2));
};

const evaluateFinalResult = (student) => {
  const norm = normalizeStudent(student);
  const term1Total = getTermTotal(norm.term1);
  const term2Total = getTermTotal(norm.term2);
  const combinedTotal = Number((term1Total + term2Total).toFixed(2));
  const final1Raw = getFinalExamRawSum(norm.term1);
  const final2Raw = getFinalExamRawSum(norm.term2);
  const finalsCombined = Number((final1Raw + final2Raw).toFixed(2));
  const meetsFinalsCondition = finalsCombined >= FINALS_COMBINED_PASS_MARK;
  const meetsTotalCondition = combinedTotal >= FINAL_TOTAL_PASS_MARK;
  const passedDirectly = meetsFinalsCondition && meetsTotalCondition;
  const retakeTotal = getRetakeTotal(norm.retake);
  const passedRetake = !passedDirectly && retakeTotal >= RETAKE_PASS_MARK;
  let statusLabel = "دور ثاني";
  let statusType = "fail";
  if (passedDirectly) {
    statusLabel = "ناجح";
    statusType = "pass";
  } else if (passedRetake) {
    statusLabel = "ناجح (دور ثاني)";
    statusType = "pass";
  } else if (retakeTotal > 0) {
    statusLabel = "راسب";
    statusType = "fail";
  }
  return {
    term1Total,
    term2Total,
    combinedTotal,
    finalsCombined,
    meetsFinalsCondition,
    meetsTotalCondition,
    passedDirectly,
    retakeTotal,
    passedRetake,
    statusLabel,
    statusType,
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

export default function GradeSheet({ schoolId, gradeId, sectionId, navigate }) {
  const [db, setDb] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const isHydratedRef = useRef(false);

  const [activeTab, setActiveTab] = useState("term1"); // "term1" | "term2" | "finalResult"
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
    if (isRosterOpen) {
      setRosterNamesText(buildRosterTextFromStudents(sortedAllStudents));
      setIsRosterOpen(false);
    } else {
      setRosterNamesText(buildRosterTextFromStudents(sortedAllStudents));
      setIsRosterOpen(true);
    }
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

  const handleUpdateTermGrade = (studentId, termKey, categoryId, fieldId, value) => {
    const maxAllowed = CATEGORY_RULES[categoryId]?.max?.[fieldId] ?? 100;
    const numericValue = value === "" ? 0 : Math.max(0, Math.min(maxAllowed, Number(value) || 0));
    updateSection((section) => ({
      ...section,
      students: section.students.map((rawStudent) => {
        if (rawStudent.id !== studentId) return rawStudent;
        const student = normalizeStudent(rawStudent);
        const updatedCat = normalizeCategory(categoryId, {
          ...student[termKey][categoryId],
          [fieldId]: numericValue,
        });
        return {
          ...student,
          [termKey]: {
            ...student[termKey],
            [categoryId]: updatedCat,
          },
        };
      }),
    }));
  };

  const handleUpdateRetakeField = (studentId, fieldId, value) => {
    const fieldRule = RETAKE_FIELDS.find((f) => f.id === fieldId);
    const maxAllowed = fieldRule ? fieldRule.max : 48;
    const numericValue = value === "" ? 0 : Math.max(0, Math.min(maxAllowed, Number(value) || 0));
    updateSection((section) => ({
      ...section,
      students: section.students.map((rawStudent) => {
        if (rawStudent.id !== studentId) return rawStudent;
        const student = normalizeStudent(rawStudent);
        return {
          ...student,
          retake: {
            ...student.retake,
            [fieldId]: numericValue,
          },
        };
      }),
    }));
  };

  const handleDeleteStudent = (studentId) => {
    if (!window.confirm("هل تريد حذف هذا الطالب من الفصل الأول والفصل الثاني؟")) return;
    updateSection((section) => ({
      ...section,
      students: section.students.filter((student) => student.id !== studentId),
    }));
  };

  const getTabPrintLabel = () => {
    if (activeTab === "term1") return "الفصل الأول";
    if (activeTab === "term2") return "الفصل الثاني";
    return "النتيجة النهائية";
  };

  const handleSaveCurrentVersionPDF = () => {
    const originalTitle = document.title;
    const cleanGrade = currentGradeObj?.label || "";
    const cleanSection = activeSection?.name || "";
    document.title = `${cleanGrade} - ${cleanSection} (${getTabPrintLabel()})`;
    window.print();
    setTimeout(() => {
      document.title = originalTitle;
    }, 300);
  };

  const displayedStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedAllStudents.filter((student) => {
      const matchesName = !q || (student.name || "").toLowerCase().includes(q);
      if (!matchesName) return false;
      if (statusFilter === "all") return true;
      if (activeTab === "term1" || activeTab === "term2") {
        const passed = getTermTotal(student[activeTab]) >= TERM_PASS_MARK;
        return statusFilter === "passed" ? passed : !passed;
      }
      const res = evaluateFinalResult(student);
      const passed = res.passedDirectly || res.passedRetake;
      return statusFilter === "passed" ? passed : !passed;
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

  const allSubColumns = [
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
          min-width: 44px;
          padding: 5px 3px;
        }
        .qb-grade-table .status-cell,
        .qb-grade-table .qb-print-hide-col {
          min-width: 105px;
          padding-left: 10px;
          padding-right: 10px;
          white-space: nowrap;
        }
        .qb-grade-table .status-cell .qb-badge,
        .qb-grade-table .qb-print-hide-col .qb-delete-btn {
          white-space: nowrap;
          display: inline-block;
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
            دفتر درجات القرآن الكريم - {getTabPrintLabel()}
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

        <div className="qb-print-only-header">
          {currentGradeObj?.label} - {activeSection?.name} ({getTabPrintLabel()})
        </div>

        <div className="qb-sheet-topline qb-no-print">
          <div className="qb-sheet-school-info">
            معلومات الشعبة — {getTabPrintLabel()}
            <div className="qb-sheet-school-path">
              {currentSchoolName} ← {currentGradeObj?.label} ← {activeSection?.name}
            </div>
            <div className="qb-student-count">عدد الطلاب {displayedStudents.length}</div>
          </div>
          <div className="qb-sheet-actions">
            <button
              type="button"
              className="qb-pdf-btn"
              onClick={handleSaveCurrentVersionPDF}
            >
              حفظ نسخة {getTabPrintLabel()} (PDF) ▣
            </button>
          </div>
        </div>

        <div className="qb-term-switcher qb-no-print">
          <button
            type="button"
            onClick={() => setActiveTab("term1")}
            className={`qb-term-btn ${activeTab === "term1" ? "active" : ""}`}
          >
            الفصل الأول
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("term2")}
            className={`qb-term-btn ${activeTab === "term2" ? "active" : ""}`}
          >
            الفصل الثاني
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("finalResult")}
            className={`qb-term-btn ${activeTab === "finalResult" ? "active" : ""}`}
          >
            النتيجة النهائية
          </button>
        </div>

        <form onSubmit={handleAddStudent} className="qb-add-student-row qb-no-print">
          <input
            type="text"
            value={newStudentName}
            onChange={(e) => setNewStudentName(e.target.value)}
            placeholder="اسم الطالب (يُضاف تلقائياً في الفصل الأول والثاني)..."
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
              htmlFor="qb-bulk-students-input"
              style={{ display: "block", fontSize: "13.5px", fontWeight: 700, marginBottom: "8px" }}
            >
              أسماء طلاب الشعبة (اسم في كل سطر أو مفصول بفاصلة — أضف اسماً أو احذف اسماً ثم اضغط حفظ):
            </label>
            <textarea
              id="qb-bulk-students-input"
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
            <label htmlFor="qb-grade-status-filter" style={{ fontSize: "13px", fontWeight: 700 }}>
              تصنيف الجدول:
            </label>
            <select
              id="qb-grade-status-filter"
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

        {(activeTab === "term1" || activeTab === "term2") && (
          <div key={activeTab} className="qb-grade-table-wrap qb-view-transition">
            <table className="qb-grade-table">
              <thead>
                <tr>
                  <th className="student-name-cell" rowSpan="2">
                    اسم الطالب
                  </th>
                  {GRADE_CATEGORIES.map((category) => (
                    <th key={category.id} colSpan={allSubColumns.length}>
                      {category.label}
                    </th>
                  ))}
                  <th className="total-cell" rowSpan="2">
                    مجموع
                    <br />
                    الفصل
                  </th>
                  <th className="status-cell" rowSpan="2">
                    الحالة
                  </th>
                  <th className="qb-print-hide-col" rowSpan="2">
                    إجراء
                  </th>
                </tr>
                <tr>
                  {GRADE_CATEGORIES.map((category) =>
                    allSubColumns.map((col) => {
                      const maxVal = !col.isApproved
                        ? CATEGORY_RULES[category.id]?.max?.[col.id]
                        : null;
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
                  const termData = student[activeTab];
                  const total = getTermTotal(termData);
                  const passed = total >= TERM_PASS_MARK;

                  return (
                    <tr key={student.id}>
                      <td className="student-name-cell">{student.name}</td>
                      {GRADE_CATEGORIES.map((category) =>
                        allSubColumns.map((col) => {
                          const catData = termData[category.id];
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
                          const maxAllowed = CATEGORY_RULES[category.id]?.max?.[col.id] ?? 100;
                          return (
                            <td key={`${student.id}-${category.id}-${col.id}`} className="grade-cell">
                              <input
                                type="number"
                                min="0"
                                max={maxAllowed}
                                step="0.5"
                                value={catData[col.id] ?? 0}
                                onChange={(e) =>
                                  handleUpdateTermGrade(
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
                        <span className="qb-total-value">{total}</span>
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
                      colSpan={GRADE_CATEGORIES.length * allSubColumns.length + 4}
                      className="qb-sheet-empty"
                    >
                      لا يوجد طلاب مطابقون للبحث أو التصنيف الحالي.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === "finalResult" && (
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
                    الفصل الأول
                    <span className="qb-sub-note">(من 40)</span>
                  </th>
                  <th rowSpan="2">
                    مجموع
                    <br />
                    الفصل الثاني
                    <span className="qb-sub-note">(من 40)</span>
                  </th>
                  <th rowSpan="2">
                    مجموع
                    <br />
                    امتحاني النهائي
                  </th>
                  <th colSpan={RETAKE_FIELDS.length + 1}>
                    امتحان الدور الثاني
                    <span className="qb-max-sub">(من {RETAKE_MAX_SCORE})</span>
                  </th>
                  <th className="total-cell" rowSpan="2">
                    المجموع
                    <br />
                    النهائي
                  </th>
                  <th className="status-cell" rowSpan="2">
                    النتيجة
                  </th>
                  <th className="qb-print-hide-col" rowSpan="2">
                    إجراء
                  </th>
                </tr>
                <tr>
                  {RETAKE_FIELDS.map((field) => (
                    <th key={field.id} className="grade-cell">
                      {field.label}
                      <br />
                      <span className="qb-max-sub">({field.max})</span>
                    </th>
                  ))}
                  <th className="grade-cell qb-approved-header">
                    مجموع
                    <br />
                    الدور الثاني
                  </th>
                </tr>
              </thead>
              <tbody>
                {displayedStudents.map((student) => {
                  const result = evaluateFinalResult(student);

                  return (
                    <tr key={student.id}>
                      <td className="student-name-cell">{student.name}</td>
                      <td>{result.term1Total}</td>
                      <td>{result.term2Total}</td>
                      <td>{result.finalsCombined}</td>
                      {RETAKE_FIELDS.map((field) => (
                        <td key={`${student.id}-retake-${field.id}`} className="grade-cell">
                          <input
                            type="number"
                            min="0"
                            max={field.max}
                            step="0.5"
                            value={student.retake[field.id] ?? 0}
                            onChange={(e) =>
                              handleUpdateRetakeField(student.id, field.id, e.target.value)
                            }
                            className="qb-grade-input"
                            aria-label={`${student.name} - الدور الثاني - ${field.label}`}
                          />
                        </td>
                      ))}
                      <td className="grade-cell qb-approved-cell">
                        {result.retakeTotal} / {RETAKE_MAX_SCORE}
                      </td>
                      <td className="total-cell">
                        <span className="qb-total-value">
                          {result.passedRetake ? result.retakeTotal : result.combinedTotal}
                        </span>
                      </td>
                      <td className="status-cell">
                        <span className={`qb-badge ${result.statusType}`}>
                          {result.statusLabel}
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
                    <td colSpan={RETAKE_FIELDS.length + 7} className="qb-sheet-empty">
                      لا يوجد طلاب مطابقون للبحث أو التصنيف الحالي.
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