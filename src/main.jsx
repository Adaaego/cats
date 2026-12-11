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

// Route protection
import ProtectedRoute from "./components/ProtectedRoute.jsx";

// Context
import { AuthProvider } from "./firebase/authContext.jsx";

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
      {
        path: "dashboard",
        element: (
          <ProtectedRoute allowedRoles={["admin"]}>
            <Dashboard />
          </ProtectedRoute>
        ),
      },
      {
        path: "attendance",
        element: (
          <ProtectedRoute allowedRoles={["attendance"]}>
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