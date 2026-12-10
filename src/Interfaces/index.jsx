import { useEffect, useMemo, useRef, useState } from "react";
import {
  supabase,
  DASHBOARD_STATE_TABLE,
  DASHBOARD_STATE_ROW_ID,
} from "../supabaseClient";
import "./styles.css";

const STUDENT_RECORDS_TABLE = "quran_student_records";

const GRADES = [
  { id: "g1", label: "اولى ثانوي" },
  { id: "g2_sci", label: "ثاني ثانوي-علمي" },
  { id: "g2_lit", label: "ثاني ثانوي-أدبي" },
  { id: "g3_sci", label: "ثالث ثانوي-علمي" },
  { id: "g3_lit", label: "ثالث ثانوي-أدبي" },
];

const GRADE3_IDS = ["g3_sci", "g3_lit"];

const getSectionSheetRoute = (schoolId, gradeId, sectionId) => {
  if (GRADE3_IDS.includes(gradeId)) {
    return `/schools/${schoolId}/grade3/${gradeId}/sections/${sectionId}`;
  }
  return `/schools/${schoolId}/grades/${gradeId}/sections/${sectionId}`;
};

const SCHOOLS = [
  { id: "school_1", label: "المدرسة الاولى" },
  { id: "school_2", label: "المدرسة الثانية" },
];

const DEFAULT_SCHOOL_NAMES = SCHOOLS.reduce((acc, school) => {
  acc[school.id] = school.label;
  return acc;
}, {});

const FIELD_IDS = ["memorization", "recitation", "tajweed", "meaning"];

const clampNum = (val, max) => {
  const n = Number(val);
  return Number.isNaN(n) ? 0 : Math.max(0, Math.min(max, n));
};

const round2Num = (n) => Number(Number(n || 0).toFixed(2));

const avgArr = (arr = []) =>
  arr.length
    ? round2Num(arr.reduce((a, b) => a + (Number(b) || 0), 0) / arr.length)
    : 0;

// --- قواعد التقييم المطابقة لـ GradeSheet.jsx (أولى وثاني ثانوي) ---
const SHEET1_LIMITS = {
  finalTotalPass: 40,
  finalsCombinedPass: 19.2,
  retakePass: 24,
};

const SHEET1_CATEGORIES = [
  {
    id: "daily",
    divisor: 4,
    max: { memorization: 5, recitation: 4, tajweed: 4, meaning: 3 },
  },
  {
    id: "average",
    divisor: 4,
    max: { memorization: 5, recitation: 4, tajweed: 4, meaning: 3 },
  },
  {
    id: "midterm",
    divisor: 2,
    max: { memorization: 8, recitation: 3, tajweed: 3, meaning: 2 },
  },
  {
    id: "final",
    divisor: 1,
    max: { memorization: 8, recitation: 6, tajweed: 6, meaning: 4 },
  },
];

const SHEET1_CAT_MAP = Object.fromEntries(
  SHEET1_CATEGORIES.map((c) => [c.id, c])
);

const normSheet1Cat = (catId, raw) => {
  const { max } = SHEET1_CAT_MAP[catId];
  if (catId === "daily") {
    return {
      attemptsByField: Object.fromEntries(
        FIELD_IDS.map((id) => {
          const list = raw?.attemptsByField?.[id];
          return [
            id,
            Array.isArray(list) && list.length
              ? list.map((v) => clampNum(v, max[id]))
              : [clampNum(raw?.[id] ?? 0, max[id])],
          ];
        })
      ),
    };
  }
  if (catId === "average") {
    const src = Array.isArray(raw?.tests) && raw.tests.length ? raw.tests : [raw || {}];
    return {
      tests: src.map((t) =>
        Object.fromEntries(FIELD_IDS.map((id) => [id, clampNum(t?.[id] ?? 0, max[id])]))
      ),
    };
  }
  return Object.fromEntries(
    FIELD_IDS.map((id) => [id, clampNum(raw?.[id] ?? 0, max[id])])
  );
};

const getSheet1TermTotals = (rawTerm, fallbackScore = 0) => {
  const base = rawTerm && typeof rawTerm === "object" ? rawTerm : {};
  const summaries = Object.fromEntries(
    SHEET1_CATEGORIES.map(({ id, divisor }) => {
      const norm = normSheet1Cat(id, base[id]);
      const vals = {};
      if (id === "daily") {
        FIELD_IDS.forEach((f) => (vals[f] = avgArr(norm.attemptsByField[f])));
      } else if (id === "average") {
        FIELD_IDS.forEach((f) => (vals[f] = avgArr(norm.tests.map((t) => t[f]))));
      } else {
        FIELD_IDS.forEach((f) => (vals[f] = round2Num(norm[f] ?? 0)));
      }
      const sum = FIELD_IDS.reduce((acc, f) => acc + vals[f], 0);
      return [id, { values: vals, approved: round2Num(sum / divisor) }];
    })
  );

  if (!rawTerm && fallbackScore > 0) {
    const finNorm = normSheet1Cat("final", { memorization: fallbackScore });
    const finSum = FIELD_IDS.reduce((acc, f) => acc + finNorm[f], 0);
    summaries.final = { values: finNorm, approved: round2Num(finSum) };
  }

  const yearWork = round2Num(
    summaries.daily.approved +
      summaries.average.approved +
      summaries.midterm.approved
  );
  const total = round2Num(yearWork + summaries.final.approved);
  return { summaries, total };
};

const isGrade1Or2StudentPassed = (student) => {
  const hasTerm1 = Boolean(student.term1 || student.grades);
  const fallback =
    !hasTerm1 && student.score != null ? Number(student.score) || 0 : 0;

  const t1 = getSheet1TermTotals(student.term1 || student.grades || {}, fallback);
  const t2 = getSheet1TermTotals(student.term2 || {}, 0);

  const combinedTotal = round2Num(t1.total + t2.total);
  const finalsCombined = round2Num(
    t1.summaries.final.approved + t2.summaries.final.approved
  );

  const passedDirectly =
    finalsCombined >= SHEET1_LIMITS.finalsCombinedPass &&
    combinedTotal >= SHEET1_LIMITS.finalTotalPass;

  if (passedDirectly) return true;

  const retakeMaxMap = {
    memorization: 20,
    recitation: 8,
    tajweed: 8,
    meaning: 12,
  };
  const retakeTotal = round2Num(
    FIELD_IDS.reduce(
      (acc, id) => acc + clampNum(student.retake?.[id] ?? 0, retakeMaxMap[id]),
      0
    )
  );

  return !passedDirectly && retakeTotal >= SHEET1_LIMITS.retakePass;
};

// --- قواعد التقييم المطابقة لـ GradeSheet3.jsx (ثالث ثانوي) ---
const SHEET3_LIMITS = {
  yearFinalPass: 28,
  finalTotalPass: 40,
};

const SHEET3_CATEGORIES = [
  {
    id: "daily",
    divisor: 3,
    max: { memorization: 3, recitation: 2, tajweed: 2, meaning: 2 },
  },
  {
    id: "monthly",
    divisor: 4,
    max: { memorization: 4, recitation: 3, tajweed: 3, meaning: 2 },
  },
  {
    id: "periodEnd",
    divisor: 4,
    max: { memorization: 7, recitation: 6, tajweed: 6, meaning: 5 },
  },
];

const SHEET3_CAT_MAP = Object.fromEntries(
  SHEET3_CATEGORIES.map((c) => [c.id, c])
);

const YEAR_FINAL_MAX_MAP = {
  memorization: 20,
  recitation: 10,
  tajweed: 10,
  meaning: 16,
};

const normSheet3Cat = (catId, raw) => {
  const { max } = SHEET3_CAT_MAP[catId];
  if (catId === "daily") {
    return {
      attemptsByField: Object.fromEntries(
        FIELD_IDS.map((id) => {
          const list = raw?.attemptsByField?.[id];
          return [
            id,
            Array.isArray(list) && list.length
              ? list.map((v) => clampNum(v, max[id]))
              : [clampNum(raw?.[id] ?? 0, max[id])],
          ];
        })
      ),
    };
  }
  if (catId === "monthly") {
    const src = Array.isArray(raw?.tests) && raw.tests.length ? raw.tests : [raw || {}];
    return {
      tests: src.map((t) =>
        Object.fromEntries(FIELD_IDS.map((id) => [id, clampNum(t?.[id] ?? 0, max[id])]))
      ),
    };
  }
  return Object.fromEntries(
    FIELD_IDS.map((id) => [id, clampNum(raw?.[id] ?? 0, max[id])])
  );
};

const getSheet3PeriodTotal = (rawPeriod) => {
  const src =
    rawPeriod && typeof rawPeriod === "object"
      ? {
          daily: rawPeriod.daily,
          monthly: rawPeriod.monthly || rawPeriod.average || rawPeriod.quizzes,
          periodEnd: rawPeriod.periodEnd || rawPeriod.final || rawPeriod.periodExam,
        }
      : {};

  const sum = SHEET3_CATEGORIES.reduce((acc, { id, divisor }) => {
    const norm = normSheet3Cat(id, src[id]);
    const vals = {};
    if (id === "daily") {
      FIELD_IDS.forEach((f) => (vals[f] = avgArr(norm.attemptsByField[f])));
    } else if (id === "monthly") {
      FIELD_IDS.forEach((f) => (vals[f] = avgArr(norm.tests.map((t) => t[f]))));
    } else {
      FIELD_IDS.forEach((f) => (vals[f] = round2Num(norm[f] ?? 0)));
    }
    const catSum = FIELD_IDS.reduce((a, f) => a + vals[f], 0);
    return acc + round2Num(catSum / divisor);
  }, 0);

  return round2Num(sum);
};

const isGrade3StudentPassed = (student) => {
  const p1Total = getSheet3PeriodTotal(student.period1);
  const p2Total = getSheet3PeriodTotal(student.period2);
  const periodsCombined = round2Num(p1Total + p2Total);

  const yearFinalTotal = round2Num(
    FIELD_IDS.reduce(
      (acc, id) =>
        acc + clampNum(student.yearFinal?.[id] ?? 0, YEAR_FINAL_MAX_MAP[id]),
      0
    )
  );

  const grandTotal = round2Num(periodsCombined + yearFinalTotal);
  return (
    yearFinalTotal >= SHEET3_LIMITS.yearFinalPass &&
    grandTotal >= SHEET3_LIMITS.finalTotalPass
  );
};

// دالة موحدة لتحديد نجاح الطالب حسب الصف
const isStudentPassedByGrade = (student, gradeId) => {
  if (!student || typeof student !== "object") return false;
  if (GRADE3_IDS.includes(gradeId)) {
    return isGrade3StudentPassed(student);
  }
  return isGrade1Or2StudentPassed(student);
};

// تهيئة قاعدة بيانات فارغة تماماً بدون أي شعب أو طلاب افتراضيين
const createDefaultData = () => {
  const buildEmptySchoolGrades = () => {
    const obj = {};
    GRADES.forEach((g) => {
      obj[g.id] = {
        sections: [],
      };
    });
    return obj;
  };

  return {
    schoolNames: { ...DEFAULT_SCHOOL_NAMES },
    school_1: buildEmptySchoolGrades(),
    school_2: buildEmptySchoolGrades(),
  };
};

// الحفاظ على جميع حقول الطالب وأسماء المدارس دون مسحها
const normalizeDatabasePayload = (rawPayload) => {
  const base = createDefaultData();
  if (!rawPayload || typeof rawPayload !== "object") {
    return base;
  }

  SCHOOLS.forEach(({ id: schoolId, label: defaultLabel }) => {
    const customName = rawPayload?.schoolNames?.[schoolId];
    base.schoolNames[schoolId] =
      typeof customName === "string" && customName.trim()
        ? customName.trim()
        : defaultLabel;

    const rawSchool = rawPayload[schoolId] || {};
    GRADES.forEach(({ id: gradeId }) => {
      const rawSections = rawSchool[gradeId]?.sections || [];
      base[schoolId][gradeId] = {
        sections: Array.isArray(rawSections)
          ? rawSections.map((section) => ({
              ...section,
              students: Array.isArray(section.students)
                ? section.students.map((st) => ({ ...st }))
                : [],
            }))
          : [],
      };
    });
  });

  return base;
};

const flattenStudentsFromDb = (payload) => {
  const map = new Map();
  if (!payload || typeof payload !== "object") return map;

  SCHOOLS.forEach(({ id: schoolId }) => {
    const rawSchool = payload[schoolId] || {};
    GRADES.forEach(({ id: gradeId }) => {
      const sections = rawSchool[gradeId]?.sections || [];
      if (!Array.isArray(sections)) return;
      sections.forEach((section) => {
        if (!section?.id || !Array.isArray(section.students)) return;
        section.students.forEach((st) => {
          if (!st?.id) return;
          const record = {
            student_id: st.id,
            school_id: schoolId,
            grade_id: gradeId,
            section_id: section.id,
            student_payload: {
              ...st,
              passed: isStudentPassedByGrade(st, gradeId),
            },
          };
          map.set(st.id, JSON.stringify(record));
        });
      });
    });
  });

  return map;
};

const PeopleIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const GroupIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
    <circle cx="12" cy="7" r="3" />
    <circle cx="6" cy="9" r="2.3" />
    <circle cx="18" cy="9" r="2.3" />
    <path d="M7.5 18.5c0-2.5 2-4.2 4.5-4.2s4.5 1.7 4.5 4.2v1h-9v-1z" />
    <path d="M2.5 18.5c0-1.9 1.4-3.2 3.3-3.2.7 0 1.4.2 1.9.5-.8.8-1.2 1.8-1.2 2.9v.8h-4v-1z" />
    <path d="M21.5 18.5c0-1.9-1.4-3.2-3.3-3.2-.7 0-1.4.2-1.9.5.8.8 1.2 1.8 1.2 2.9v.8h4v-1z" />
  </svg>
);

const CheckCircleIcon = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
    <polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);

const AlertCircleIcon = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);

const IslamicBadgeIcon = () => (
  <svg width="32" height="32" viewBox="0 0 36 36" fill="none">
    <rect x="7" y="7" width="22" height="22" rx="2" stroke="#d8c37a" strokeWidth="1.6" />
    <rect x="18" y="2.5" width="22" height="22" rx="2" transform="rotate(45 18 2.5)" stroke="#d8c37a" strokeWidth="1.6" />
    <circle cx="18" cy="18" r="5" stroke="#85e065" strokeWidth="1.5" />
  </svg>
);

const EditIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </svg>
);

export default function Index({ navigate }) {
  const [db, setDb] = useState(createDefaultData);
  const [isLoading, setIsLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const isHydratedRef = useRef(false);
  const prevStudentsMapRef = useRef(new Map());

  const [activeSchool, setActiveSchool] = useState("school_1");
  const [activeGrade, setActiveGrade] = useState("g1");
  const [activeSectionId, setActiveSectionId] = useState(null);

  const [isEditingSchoolName, setIsEditingSchoolName] = useState(false);
  const [editingSchoolNameValue, setEditingSchoolNameValue] = useState("");

  const [isAddingSection, setIsAddingSection] = useState(false);
  const [newSectionName, setNewSectionName] = useState("");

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
        setSyncError("تعذر تحميل البيانات من السحابة. تحقق من الاتصال أو إعدادات Supabase.");
        isHydratedRef.current = true;
        setIsLoading(false);
        return;
      }

      if (data?.payload && Object.keys(data.payload).length > 0) {
        const normalized = normalizeDatabasePayload(data.payload);
        setDb(normalized);
        prevStudentsMapRef.current = flattenStudentsFromDb(normalized);
      } else {
        const initialPayload = createDefaultData();
        setDb(initialPayload);
        prevStudentsMapRef.current = flattenStudentsFromDb(initialPayload);
        await supabase.from(DASHBOARD_STATE_TABLE).upsert(
          {
            id: DASHBOARD_STATE_ROW_ID,
            payload: initialPayload,
          },
          { onConflict: "id" }
        );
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
    if (!isHydratedRef.current || isLoading) return;

    const persistState = async () => {
      const { error } = await supabase.from(DASHBOARD_STATE_TABLE).upsert(
        {
          id: DASHBOARD_STATE_ROW_ID,
          payload: db,
        },
        { onConflict: "id" }
      );

      if (error) {
        setSyncError("حدث خطأ أثناء حفظ التعديلات على قاعدة البيانات.");
      } else {
        setSyncError("");
      }
    };

    persistState();

    const currentMap = new Map();
    const changedRecords = [];

    SCHOOLS.forEach(({ id: schoolId }) => {
      const rawSchool = db?.[schoolId] || {};
      GRADES.forEach(({ id: gradeId }) => {
        const sections = rawSchool[gradeId]?.sections || [];
        if (!Array.isArray(sections)) return;
        sections.forEach((section) => {
          if (!section?.id || !Array.isArray(section.students)) return;
          section.students.forEach((st) => {
            if (!st?.id) return;
            const recordObj = {
              student_id: st.id,
              school_id: schoolId,
              grade_id: gradeId,
              section_id: section.id,
              student_payload: {
                ...st,
                passed: isStudentPassedByGrade(st, gradeId),
              },
            };
            const serialized = JSON.stringify(recordObj);
            currentMap.set(st.id, serialized);

            if (prevStudentsMapRef.current.get(st.id) !== serialized) {
              changedRecords.push({
                ...recordObj,
                updated_at: new Date().toISOString(),
              });
            }
          });
        });
      });
    });

    prevStudentsMapRef.current = currentMap;

    if (!changedRecords.length) return;

    const timer = setTimeout(() => {
      supabase
        .from(STUDENT_RECORDS_TABLE)
        .upsert(changedRecords, { onConflict: "student_id" })
        .then(({ error }) => {
          if (error) {
            console.error("Failed to sync changed student records from index:", error);
          }
        });
    }, 1500);

    return () => clearTimeout(timer);
  }, [db, isLoading]);

  const currentGradeObj = GRADES.find((g) => g.id === activeGrade);
  const currentSchoolName =
    db?.schoolNames?.[activeSchool] || DEFAULT_SCHOOL_NAMES[activeSchool] || "";

  const startEditingSchoolName = () => {
    setEditingSchoolNameValue(currentSchoolName);
    setIsEditingSchoolName(true);
  };

  const handleSaveSchoolName = (e) => {
    e.preventDefault();
    const trimmed = editingSchoolNameValue.trim();
    if (!trimmed) return;

    setDb((prev) => ({
      ...prev,
      schoolNames: {
        ...(prev?.schoolNames || DEFAULT_SCHOOL_NAMES),
        [activeSchool]: trimmed,
      },
    }));

    setIsEditingSchoolName(false);
  };

  const sections = useMemo(() => {
    return db?.[activeSchool]?.[activeGrade]?.sections || [];
  }, [db, activeSchool, activeGrade]);

  useEffect(() => {
    if (sections.length === 0) {
      setActiveSectionId(null);
    } else if (!sections.some((s) => s.id === activeSectionId)) {
      setActiveSectionId(sections[0].id);
    }
  }, [sections, activeSectionId]);

  const activeSection = useMemo(() => {
    return sections.find((s) => s.id === activeSectionId) || sections[0] || null;
  }, [sections, activeSectionId]);

  const sectionStatsList = useMemo(() => {
    return sections.map((sec) => {
      const total = sec.students.length;
      const passed = sec.students.filter((st) => isStudentPassedByGrade(st, activeGrade)).length;
      const failed = total - passed;
      const passRate = total > 0 ? Math.round((passed / total) * 100) : 0;
      return {
        ...sec,
        total,
        passed,
        failed,
        passRate,
      };
    });
  }, [sections, activeGrade]);

  const gradeTotals = useMemo(() => {
    const totalStudents = sectionStatsList.reduce((acc, s) => acc + s.total, 0);
    const totalPassed = sectionStatsList.reduce((acc, s) => acc + s.passed, 0);
    const totalFailed = sectionStatsList.reduce((acc, s) => acc + s.failed, 0);
    const passRate = totalStudents > 0 ? Math.round((totalPassed / totalStudents) * 100) : 0;
    const failRate = totalStudents > 0 ? Math.max(0, 100 - passRate) : 0;
    return { totalStudents, totalPassed, totalFailed, passRate, failRate };
  }, [sectionStatsList]);

  const handleAddSection = (e) => {
    e.preventDefault();
    const trimmed = newSectionName.trim();
    if (!trimmed) return;

    const newSec = {
      id: "sec_" + Date.now(),
      name: trimmed,
      students: [],
    };

    setDb((prev) => {
      const prevSections = prev?.[activeSchool]?.[activeGrade]?.sections || [];
      return {
        ...prev,
        [activeSchool]: {
          ...prev[activeSchool],
          [activeGrade]: {
            ...prev[activeSchool][activeGrade],
            sections: [...prevSections, newSec],
          },
        },
      };
    });

    setActiveSectionId(newSec.id);
    setNewSectionName("");
    setIsAddingSection(false);
  };

  const handleDeleteSection = (sectionId) => {
    if (!window.confirm("هل تريد حذف هذه الشعبة وجميع بياناتها؟")) return;
    setDb((prev) => {
      const filtered = prev[activeSchool][activeGrade].sections.filter((s) => s.id !== sectionId);
      if (activeSectionId === sectionId) {
        setActiveSectionId(filtered[0] ? filtered[0].id : null);
      }
      return {
        ...prev,
        [activeSchool]: {
          ...prev[activeSchool],
          [activeGrade]: {
            ...prev[activeSchool][activeGrade],
            sections: filtered,
          },
        },
      };
    });
  };

  return (
    <div lang="ar" dir="rtl" translate="no" className="qb-app notranslate">
      <header className="qb-header">
        <div className="qb-header-brand">
          <IslamicBadgeIcon />
          <h1 className="qb-main-title">
            دفتر درجات القرآن الكريم - الصفحة الرئيسية
          </h1>
        </div>

        <div className="qb-school-tabs">
          {SCHOOLS.map((school) => {
            const isActive = activeSchool === school.id;
            const schoolLabel = db?.schoolNames?.[school.id] || school.label;
            return (
              <button
                key={school.id}
                type="button"
                onClick={() => {
                  setActiveSchool(school.id);
                  setIsEditingSchoolName(false);
                }}
                className={`qb-school-btn ${isActive ? "active" : ""}`}
              >
                {schoolLabel}
              </button>
            );
          })}

          <button
            type="button"
            onClick={startEditingSchoolName}
            className="qb-secondary-btn"
            title="تعديل اسم المدرسة المحددة"
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <EditIcon />
            <span>تعديل اسم المدرسة</span>
          </button>
        </div>
      </header>
      <div className="qb-ornament-bar" />

      <main key={`${activeSchool}-${activeGrade}`} className="qb-container qb-view-transition">
        {syncError && (
          <div className="qb-sheet-banner" style={{ marginBottom: "14px" }}>
            {syncError}
          </div>
        )}

        {isEditingSchoolName && (
          <form onSubmit={handleSaveSchoolName} className="qb-form-box" style={{ marginBottom: "14px" }}>
            <input
              type="text"
              value={editingSchoolNameValue}
              onChange={(e) => setEditingSchoolNameValue(e.target.value)}
              placeholder="أدخل الاسم الجديد للمدرسة"
              className="qb-input"
              autoFocus
            />
            <button type="submit" className="qb-primary-btn">
              حفظ الاسم
            </button>
            <button
              type="button"
              onClick={() => setIsEditingSchoolName(false)}
              className="qb-secondary-btn"
            >
              إلغاء
            </button>
          </form>
        )}

        <div className="qb-subheader">
          <div className="qb-subtitle">
            {currentGradeObj?.label} - {activeSection ? activeSection.name : currentSchoolName}
          </div>

          <button onClick={() => setIsAddingSection((v) => !v)} className="qb-add-sec-btn">
            <span>اضافة شعبة</span>
            <span style={{ fontSize: "20px", lineHeight: 1 }}>+</span>
          </button>
        </div>

        {isAddingSection && (
          <form onSubmit={handleAddSection} className="qb-form-box">
            <input
              type="text"
              value={newSectionName}
              onChange={(e) => setNewSectionName(e.target.value)}
              placeholder="مثال: الشعبة أ"
              className="qb-input"
            />
            <button type="submit" className="qb-primary-btn">
              حفظ الشعبة
            </button>
            <button type="button" onClick={() => setIsAddingSection(false)} className="qb-secondary-btn">
              إلغاء
            </button>
          </form>
        )}

        <div className="qb-grade-tabs">
          {GRADES.map((grade) => {
            const selected = activeGrade === grade.id;
            return (
              <button
                key={grade.id}
                onClick={() => setActiveGrade(grade.id)}
                className={`qb-grade-btn ${selected ? "active" : ""}`}
              >
                {grade.label}
              </button>
            );
          })}
        </div>

        <div className="qb-stats-grid">
          <div className="qb-stat-card">
            <div className="qb-stat-label">اجمالي طلاب الصف</div>
            <div className="qb-stat-main-row">
              <span className="qb-stat-icon-wrap">
                <PeopleIcon />
              </span>
              <span className="qb-stat-value">{gradeTotals.totalStudents} طالبا</span>
            </div>
          </div>

          <div className="qb-stat-card">
            <div className="qb-stat-label">عدد الطلاب الناجحين</div>
            <div className="qb-stat-main-row">
              <span className="qb-stat-icon-wrap">
                <CheckCircleIcon />
              </span>
              <div>
                <div className="qb-stat-value">{gradeTotals.totalPassed} طالبا</div>
                <div className="qb-stat-sub">نسبة النجاح {gradeTotals.passRate}%</div>
              </div>
            </div>
          </div>

          <div className="qb-stat-card">
            <div className="qb-stat-label">عدد الطلاب الراسبين</div>
            <div className="qb-stat-main-row">
              <span className="qb-stat-icon-wrap">
                <AlertCircleIcon />
              </span>
              <div>
                <div className="qb-stat-value">{gradeTotals.totalFailed} طالبا</div>
                <div className="qb-stat-sub">نسبة الرسوب {gradeTotals.failRate}%</div>
              </div>
            </div>
          </div>
        </div>

        <section>
          <h2 className="qb-section-heading">شعب الصف</h2>

          {isLoading ? (
            <div className="qb-sheet-banner" style={{ textAlign: "center", padding: "28px 16px" }}>
              جاري تحميل البيانات من قاعدة البيانات السحابية...
            </div>
          ) : sectionStatsList.length === 0 ? (
            <div className="qb-sheet-banner" style={{ textAlign: "center", padding: "28px 16px" }}>
              لا توجد شعب مضافة في هذا الصف حالياً. اضغط على زر <strong>«اضافة شعبة»</strong> لبدء إدخال البيانات.
            </div>
          ) : (
            <div className="qb-sections-grid">
              {sectionStatsList.map((sec) => (
                <div
                  key={sec.id}
                  onClick={() => setActiveSectionId(sec.id)}
                  className={`qb-sec-card ${activeSectionId === sec.id ? "selected" : ""}`}
                >
                  <div className="qb-sec-card-header">
                    <div className="qb-sec-title">
                      <GroupIcon />
                      <span>{sec.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSection(sec.id);
                      }}
                      className="qb-delete-btn"
                    >
                      حذف
                    </button>
                  </div>

                  <div className="qb-sec-body">
                    <div className="qb-sec-count-line">عدد طلاب الشعبة {sec.total}</div>

                    <div className="qb-sec-split-line">
                      <span>الناجحين {sec.passed}</span>
                      <span className="qb-sec-divider" />
                      <span>الراسبين {sec.failed}</span>
                    </div>

                    <div className="qb-sec-rate-label">نسبة النجاح {sec.passRate}%</div>

                    <div className="qb-progress-track">
                      <div className="qb-progress-fill" style={{ width: `${sec.passRate}%` }} />
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(getSectionSheetRoute(activeSchool, activeGrade, sec.id));
                      }}
                      className="qb-sheet-btn"
                    >
                      عرض كشف الدرجات
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
      <div className="qb-ornament-bar" />
    </div>
  );
}