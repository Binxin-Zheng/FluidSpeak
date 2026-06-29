import { lazy, Suspense, useEffect, useState } from "react";
import LandingPage from "./pages/LandingPage";
import PracticePage from "./pages/PracticePage";

const AvatarTestPage = lazy(() => import("./pages/AvatarTestPage"));
const AvatarMorphPage = lazy(() => import("./pages/AvatarMorphPage"));
const AvatarAnimPage = lazy(() => import("./pages/AvatarAnimPage"));
const AvatarLipSyncPage = lazy(() => import("./pages/AvatarLipSyncPage"));

type Route = "landing" | "practice" | "avatars-test" | "avatars-morphs" | "avatars-animations" | "avatars-lipsync";

function getRouteFromPath(): Route {
  const path = window.location.pathname;
  if (path === "/practice") return "practice";
  if (path === "/avatars/test") return "avatars-test";
  if (path === "/avatars/morphs") return "avatars-morphs";
  if (path === "/avatars/animations") return "avatars-animations";
  if (path === "/avatars/lipsync") return "avatars-lipsync";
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
    const pathMap: Record<Route, string> = {
      landing: "/",
      practice: "/practice",
      "avatars-test": "/avatars/test",
      "avatars-morphs": "/avatars/morphs",
      "avatars-animations": "/avatars/animations",
      "avatars-lipsync": "/avatars/lipsync",
    };
    const path = pathMap[routeName];
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
    setRoute(routeName);
  }

  if (route === "practice") {
    return <PracticePage onExit={() => navigate("landing")} />;
  }

  if (route === "avatars-test") {
    return <Suspense fallback={null}><AvatarTestPage /></Suspense>;
  }
  if (route === "avatars-morphs") {
    return <Suspense fallback={null}><AvatarMorphPage /></Suspense>;
  }
  if (route === "avatars-animations") {
    return <Suspense fallback={null}><AvatarAnimPage /></Suspense>;
  }
  if (route === "avatars-lipsync") {
    return <Suspense fallback={null}><AvatarLipSyncPage /></Suspense>;
  }

  return <LandingPage onStart={() => navigate("practice")} />;
}
