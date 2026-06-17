import { useState } from "react";
import LandingPage from "./pages/LandingPage";
import PracticePage from "./pages/PracticePage";

export default function App() {
  const [route, setRoute] = useState<"landing" | "practice">("landing");

  if (route === "practice") {
    return <PracticePage onExit={() => setRoute("landing")} />;
  }

  return <LandingPage onStart={() => setRoute("practice")} />;
}
