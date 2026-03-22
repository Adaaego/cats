import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { createBrowserRouter, RouterProvider } from "react-router-dom";

// app shell
import App from "./App.jsx";

// pages
import LoginPage from "./pages/LoginPage.jsx";
import Dashboard from "./pages/ManagementDashboard.jsx";
import AccessPendingPage from "./pages/AccessPendingPage.jsx";
import AttendancePage from "./pages/AttendancePage.jsx";

// routes
import ProtectedRoute from "./components/ProtectedRoute.jsx";
// context
import { AuthProvider } from "./firebase/authContext.jsx";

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
          <ProtectedRoute>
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