import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import GuestApp from "./GuestApp.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <GuestApp />
  </StrictMode>
);
