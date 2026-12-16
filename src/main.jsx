import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import "./index.css";
import App from "./App.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import InvitationRegistrationPage from "./pages/InvitationRegistrationPage.jsx";
import Dashboard from "./pages/ManagementDashboard.jsx";
import AccessPendingPage from "./pages/AccessPendingPage.jsx";
import DataEntryPage from "./pages/DataEntryPage.jsx";
import AttendancePage from "./pages/AttendancePage.jsx";
import PlatformDashboard from "./pages/PlatformDashboard.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import { OrganizationProvider } from "./firebase/organizationContext.jsx";
import { AuthProvider } from "./firebase/authContext.jsx";
import { ROLES } from "./Lib/accessConfig";

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <LoginPage /> },
      { path: "invite/:token", element: <InvitationRegistrationPage /> },
      { path: "access-pending", element: <AccessPendingPage /> },
      {
        path: "data-entry",
        element: (
          <ProtectedRoute allowedRoles={[ROLES.DATA_ENTRY]}>
            <DataEntryPage />
          </ProtectedRoute>
        ),
      },
      {
        path: "platform",
        element: (
          <ProtectedRoute allowedRoles={[ROLES.PLATFORM_OWNER]}>
            <PlatformDashboard />
          </ProtectedRoute>
        ),
      },
      {
        path: "dashboard",
        element: (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
            <Dashboard />
          </ProtectedRoute>
        ),
      },
      {
        path: "attendance",
        element: (
          <ProtectedRoute allowedRoles={[ROLES.ATTENDANCE]}>
            <AttendancePage />
          </ProtectedRoute>
        ),
      },
    ],
  },
]);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuthProvider>
      <OrganizationProvider>
        <RouterProvider router={router} />
      </OrganizationProvider>
    </AuthProvider>
  </StrictMode>
);
