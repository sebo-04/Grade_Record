import { useEffect, useMemo, useRef, useState } from "react";
import {
  supabase,
  DASHBOARD_STATE_TABLE,
  DASHBOARD_STATE_ROW_ID,
} from "../supabaseClient";
import "./styles.css";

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

const PASS_MARK = 50;

const GRADE_CATEGORIES = [
  { id: "daily", label: "الأنشطة اليومية" },
  { id: "average", label: "متوسط الاختبارات" },
  { id: "midterm", label: "امتحان منتصف الفصل" },
  { id: "final", label: "امتحان نهاية الفصل" },
];

const GRADE_FIELDS = [
  { id: "memorization", label: "حفظ" },
  { id: "recitation", label: "تلاوة" },
  { id: "tajweed", label: "تجويد" },
  { id: "meaning", label: "معنى" },
  { id: "approved", label: "المعتمد" },
];

const createEmptyGrades = () =>
  Object.fromEntries(
    GRADE_CATEGORIES.map(({ id }) => [
      id,
      Object.fromEntries(GRADE_FIELDS.map(({ id: field }) => [field, 0])),
    ])
  );

const normalizeStudent = (student) => {
  if (student.grades) return { ...student, grades: student.grades };
  const grades = createEmptyGrades();
  grades.final.approved = Number(student.score) || 0;
  return { ...student, grades };
};

const getStudentTotal = (student) =>
  GRADE_CATEGORIES.reduce(
    (total, category) => total + (Number(student.grades?.[category.id]?.approved) || 0),
    0
  );

const isStudentPassed = (student) => getStudentTotal(student) / GRADE_CATEGORIES.length >= PASS_MARK;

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
    school_1: buildEmptySchoolGrades(),
    school_2: buildEmptySchoolGrades(),
  };
};

const normalizeDatabasePayload = (rawPayload) => {
  const base = createDefaultData();
  if (!rawPayload || typeof rawPayload !== "object") {
    return base;
  }

  SCHOOLS.forEach(({ id: schoolId }) => {
    const rawSchool = rawPayload[schoolId] || {};
    GRADES.forEach(({ id: gradeId }) => {
      const rawSections = rawSchool[gradeId]?.sections || [];
      base[schoolId][gradeId] = {
        sections: Array.isArray(rawSections)
          ? rawSections.map((section) => ({
              ...section,
              students: Array.isArray(section.students)
                ? section.students.map(normalizeStudent)
                : [],
            }))
          : [],
      };
    });
  });

  return base;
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

export default function Index({ navigate }) {
  const [db, setDb] = useState(createDefaultData);
  const [isLoading, setIsLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const isHydratedRef = useRef(false);

  const [activeSchool, setActiveSchool] = useState("school_1");
  const [activeGrade, setActiveGrade] = useState("g1");
  const [activeSectionId, setActiveSectionId] = useState(null);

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
        setDb(normalizeDatabasePayload(data.payload));
      } else {
        const initialPayload = createDefaultData();
        setDb(initialPayload);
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
  }, [db, isLoading]);

  const currentGradeObj = GRADES.find((g) => g.id === activeGrade);
  const currentSchoolObj = SCHOOLS.find((s) => s.id === activeSchool);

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
      const passed = sec.students.filter((st) => isStudentPassed(normalizeStudent(st))).length;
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
  }, [sections]);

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
            return (
              <button
                key={school.id}
                onClick={() => {
                  setActiveSchool(school.id);
                }}
                className={`qb-school-btn ${isActive ? "active" : ""}`}
              >
                {school.label}
              </button>
            );
          })}
        </div>
      </header>
      <div className="qb-ornament-bar" />

      <main key={`${activeSchool}-${activeGrade}`} className="qb-container qb-view-transition">
        {syncError && (
          <div className="qb-sheet-banner" style={{ marginBottom: "14px" }}>
            {syncError}
          </div>
        )}

        <div className="qb-subheader">
          <div className="qb-subtitle">
            {currentGradeObj?.label} - {activeSection ? activeSection.name : currentSchoolObj?.label}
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