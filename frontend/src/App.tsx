import { useEffect, useState } from "react";
import LandingPage from "./pages/LandingPage";
import PracticePage from "./pages/PracticePage";

function getRouteFromPath() {
  return window.location.pathname === "/practice" ? "practice" : "landing";
}

export default function App() {
  const [route, setRoute] = useState<"landing" | "practice">(getRouteFromPath);

  useEffect(() => {
    const handlePopState = () => setRoute(getRouteFromPath());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function navigate(routeName: "landing" | "practice") {
    const path = routeName === "practice" ? "/practice" : "/";
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
    setRoute(routeName);
  }

  if (route === "practice") {
    return <PracticePage onExit={() => navigate("landing")} />;
  }

  return <LandingPage onStart={() => navigate("practice")} />;
}
