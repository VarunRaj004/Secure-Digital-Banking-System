import { Navigate, Route, BrowserRouter, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { Admin } from "./pages/Admin";
import { Dashboard } from "./pages/Dashboard";
import { ForgotPassword } from "./pages/ForgotPassword";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { ResetPassword } from "./pages/ResetPassword";
import { VerifyEmail } from "./pages/VerifyEmail";

// Shown only while the mount-time silent-refresh attempt is in flight —
// usually a flash, but a blank screen for even that moment reads as
// broken, not loading.
function FullScreenLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted border-t-primary" />
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { token, isRestoring } = useAuth();
  // Still waiting on the mount-time silent-refresh attempt — render
  // nothing rather than bounce to /login, which would otherwise fire
  // on every reload before the refresh cookie gets a chance to restore
  // the session.
  if (isRestoring) return <FullScreenLoading />;
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

// This only controls whether the page renders — it's a UI convenience,
// not a security boundary. The real gate is requireRole("admin") on the
// backend; a non-admin who forces this route still gets 403s from
// every call the page makes.
function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { token, role, isRestoring } = useAuth();
  if (isRestoring) return <FullScreenLoading />;
  if (!token) return <Navigate to="/login" replace />;
  if (role !== "admin") return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route
            path="/dashboard"
            element={
              <RequireAuth>
                <Dashboard />
              </RequireAuth>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireAdmin>
                <Admin />
              </RequireAdmin>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
