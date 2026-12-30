import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

if (location.search.includes("shot")) {
  import("./dev/shot").then((m) => m.runShot());
} else createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
