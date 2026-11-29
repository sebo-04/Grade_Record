import { useEffect, useMemo, useState } from "react";
import "./styles.css";

const STORAGE_KEY = "quran_schools_dashboard_v1";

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

const createDefaultData = () => {
  const makeSections = (firstCountPass, firstCountFail, secondCountPass, secondCountFail) => [
    {
      id: "sec_a",
      name: "الشعبة أ",
      students: [
        ...Array.from({ length: firstCountPass }, (_, i) => ({
          id: `p_${i}_${Math.random()}`,
          name: `طالب ناجح ${i + 1}`,
          grades: (() => {
            const grades = createEmptyGrades();
            GRADE_CATEGORIES.forEach(({ id }) => { grades[id].approved = 85; });
            return grades;
          })(),
        })),
        ...Array.from({ length: firstCountFail }, (_, i) => ({
          id: `f_${i}_${Math.random()}`,
          name: `طالب راسب ${i + 1}`,
          grades: (() => {
            const grades = createEmptyGrades();
            GRADE_CATEGORIES.forEach(({ id }) => { grades[id].approved = 35; });
            return grades;
          })(),
        })),
      ],
    },
    {
      id: "sec_b",
      name: "الشعبة ب",
      students: [
        ...Array.from({ length: secondCountPass }, (_, i) => ({
          id: `p2_${i}_${Math.random()}`,
          name: `طالب ناجح ب ${i + 1}`,
          grades: (() => {
            const grades = createEmptyGrades();
            GRADE_CATEGORIES.forEach(({ id }) => { grades[id].approved = 80; });
            return grades;
          })(),
        })),
        ...Array.from({ length: secondCountFail }, (_, i) => ({
          id: `f2_${i}_${Math.random()}`,
          name: `طالب راسب ب ${i + 1}`,
          grades: (() => {
            const grades = createEmptyGrades();
            GRADE_CATEGORIES.forEach(({ id }) => { grades[id].approved = 30; });
            return grades;
          })(),
        })),
      ],
    },
  ];

  const buildSchoolGrades = (offset = 0) => {
    const obj = {};
    GRADES.forEach((g, idx) => {
      obj[g.id] = {
        sections: makeSections(22 + offset, 3, 23, 2 + (idx % 2)),
      };
    });
    return obj;
  };

  return {
    school_1: buildSchoolGrades(0),
    school_2: buildSchoolGrades(1),
  };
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
  const [db, setDb] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : createDefaultData();
      Object.values(parsed).forEach((school) => {
        Object.values(school).forEach((grade) => {
          (grade.sections || []).forEach((section) => {
            section.students = (section.students || []).map(normalizeStudent);
          });
        });
      });
      return parsed;
    } catch {
      return createDefaultData();
    }
  });

  const [activeSchool, setActiveSchool] = useState("school_1");
  const [activeGrade, setActiveGrade] = useState("g1");
  const [activeSectionId, setActiveSectionId] = useState("sec_a");

  const [isAddingSection, setIsAddingSection] = useState(false);
  const [newSectionName, setNewSectionName] = useState("");

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }, [db]);

  const currentGradeObj = GRADES.find((g) => g.id === activeGrade);
  const currentSchoolObj = SCHOOLS.find((s) => s.id === activeSchool);

  const sections = useMemo(() => {
    return db?.[activeSchool]?.[activeGrade]?.sections || [];
  }, [db, activeSchool, activeGrade]);

  useEffect(() => {
    if (sections.length > 0 && !sections.some((s) => s.id === activeSectionId)) {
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
      const prevSections = prev[activeSchool][activeGrade].sections;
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
    if (sections.length <= 1) {
      alert("يجب أن يحتوي الصف على شعبة واحدة على الأقل.");
      return;
    }
    setDb((prev) => {
      const filtered = prev[activeSchool][activeGrade].sections.filter((s) => s.id !== sectionId);
      if (activeSectionId === sectionId && filtered[0]) {
        setActiveSectionId(filtered[0].id);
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

      <main className="qb-container">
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
              placeholder="مثال: الشعبة ج"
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
        </section>
      </main>
      <div className="qb-ornament-bar" />
    </div>
  );
}