import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import "./index.css";

// App shell
import App from "./App.jsx";

// Pages
import LoginPage from "./pages/LoginPage.jsx";
import Dashboard from "./pages/ManagementDashboard.jsx";
import AccessPendingPage from "./pages/AccessPendingPage.jsx";
import AttendancePage from "./pages/AttendancePage.jsx";
import PlatformDashboard from "./pages/PlatformDashboard.jsx";

// Route protection
import ProtectedRoute from "./components/ProtectedRoute.jsx";

// Context
import { AuthProvider } from "./firebase/authContext.jsx";

// Centralized access configuration
import { ROLES } from "./Lib/accessConfig";

// Application routes
const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      {
        index: true,
        element: <LoginPage />,
      },
      {
        path: "access-pending",
        element: <AccessPendingPage />,
      },

      // Platform Owner dashboard
      {
        path: "platform",
        element: (
          <ProtectedRoute allowedRoles={[ROLES.PLATFORM_OWNER]}>
            <PlatformDashboard />
          </ProtectedRoute>
        ),
      },

      // Organisation Administrator dashboard
      {
        path: "dashboard",
        element: (
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
            <Dashboard />
          </ProtectedRoute>
        ),
      },

      // Attendance Officer dashboard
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
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>
);