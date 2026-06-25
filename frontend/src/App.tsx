import { useEffect, useState } from "react";
import LandingPage from "./pages/LandingPage";
import PracticePage from "./pages/PracticePage";
import LiveAvatarTestPage from "./features/liveavatar-test/LiveAvatarTestPage";

type Route = "landing" | "practice" | "liveavatar-test";

function getRouteFromPath(): Route {
  if (window.location.pathname === "/practice") return "practice";
  if (window.location.pathname === "/liveavatar-test") return "liveavatar-test";
  return "landing";
}

export default function App() {
  const [route, setRoute] = useState<Route>(getRouteFromPath);

  useEffect(() => {
    const handlePopState = () => setRoute(getRouteFromPath());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function navigate(routeName: Route) {
    const paths: Record<Route, string> = {
      landing: "/",
      practice: "/practice",
      "liveavatar-test": "/liveavatar-test",
    };
    const path = paths[routeName];
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
    setRoute(routeName);
  }

  if (route === "practice") {
    return <PracticePage onExit={() => navigate("landing")} />;
  }

  if (route === "liveavatar-test") {
    return <LiveAvatarTestPage onExit={() => navigate("landing")} />;
  }

  return <LandingPage onStart={() => navigate("practice")} />;
}
