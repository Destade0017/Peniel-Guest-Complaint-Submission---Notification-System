import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import GuestCareApp from "./GuestCareApp.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <GuestCareApp />
  </StrictMode>
);
