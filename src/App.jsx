import { useCallback, useEffect, useState } from "react";
import Index from "./Interfaces/index.jsx";
import GradeSheet from "./Interfaces/GradeSheet.jsx";
import GradeSheet3 from "./Interfaces/GradeSheet3.jsx";
import "./Interfaces/styles.css";

function getRoute(pathname) {
  const grade3Match = pathname.match(
    /^\/schools\/([^/]+)\/grade3\/([^/]+)\/sections\/([^/]+)\/?$/
  );
  if (grade3Match) {
    return {
      isGrade3: true,
      schoolId: decodeURIComponent(grade3Match[1]),
      gradeId: decodeURIComponent(grade3Match[2]),
      sectionId: decodeURIComponent(grade3Match[3]),
    };
  }

  const regularMatch = pathname.match(
    /^\/schools\/([^/]+)\/grades\/([^/]+)\/sections\/([^/]+)\/?$/
  );
  if (regularMatch) {
    return {
      isGrade3: false,
      schoolId: decodeURIComponent(regularMatch[1]),
      gradeId: decodeURIComponent(regularMatch[2]),
      sectionId: decodeURIComponent(regularMatch[3]),
    };
  }

  return null;
}

export default function App() {
  const [path, setPath] = useState(window.location.pathname);

  const navigate = useCallback((nextPath) => {
    window.history.pushState({}, "", nextPath);
    setPath(window.location.pathname);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  useEffect(() => {
    const handlePopState = () => setPath(window.location.pathname);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const route = getRoute(path);

  if (!route) {
    return <Index navigate={navigate} />;
  }

  const { isGrade3, ...sheetProps } = route;

  return isGrade3 ? (
    <GradeSheet3 {...sheetProps} navigate={navigate} />
  ) : (
    <GradeSheet {...sheetProps} navigate={navigate} />
  );
}