import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { applyLocale } from "@/shared/i18n/config";
import { localeInPath } from "@/shared/i18n/paths";
import { preferredLocale } from "@/shared/i18n/preferred-locale";
import { wasHandedMeanwhile } from "@/shared/session/session-store";
import { registerServiceWorker } from "./register-service-worker";
import { routes } from "./router";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Root element not found");

// Before the first render, so a right-to-left page never shows a left-to-right frame.
applyLocale(localeInPath(window.location.pathname) ?? preferredLocale());

// A parent's page that Back brings back as it was, or in another tab, closes once a child has the device.
for (const event of ["pageshow", "storage"]) {
  window.addEventListener(event, () => {
    if (wasHandedMeanwhile()) window.location.reload();
  });
}

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={createBrowserRouter(routes)} />
  </StrictMode>,
);

registerServiceWorker();
