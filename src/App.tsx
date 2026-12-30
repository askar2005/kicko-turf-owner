import { BrowserRouter, Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";
import Login from "./components/Login";
import { clearOwnerAuth, getValidOwnerProfile } from "./lib/auth";

const AdminDashboard = lazy(() => import("./components/AdminDashboard"));
const QRScanner = lazy(() => import("./components/QRScanner"));
const Settings = lazy(() => import("./components/Settings"));
const TurfSlotManager = lazy(() => import("./components/TurfSlotManager"));

const PageFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-rose-50 via-teal-50 to-indigo-50">
    <div className="w-8 h-8 rounded-full border-4 border-teal-200 border-t-teal-500 animate-spin" />
  </div>
);

function useAdminAuth() {
  const [isAuthed, setIsAuthed] = useState<boolean>(() => {
    return !!getValidOwnerProfile();
  });
  return { isAuthed, setIsAuthed };
}

function LoginPage() {
  const nav = useNavigate();
  const { isAuthed, setIsAuthed } = useAdminAuth(); // local instance; we'll also set localStorage

  useEffect(() => {
    if (isAuthed) {
      nav("/admin", { replace: true });
    }
  }, [isAuthed, nav]);

  const handleSuccess = (admin: any) => {
    localStorage.setItem("kicko_admin_authed", "true");
    localStorage.setItem("kicko_admin_profile", JSON.stringify(admin));
    setIsAuthed(true);
    nav("/admin", { replace: true });
  };
  return <Login onAdminLoginSuccess={handleSuccess} />;
}



function AdminPage() {
  const nav = useNavigate();
  const { isAuthed, setIsAuthed } = useAdminAuth();

  useEffect(() => {
    if (!isAuthed) {
      nav("/login", { replace: true });
    }
  }, [isAuthed, nav]);

  const onLogout = () => {
    clearOwnerAuth();
    setIsAuthed(false);
    nav("/login", { replace: true });
  };

  if (!isAuthed) return null;
  return <AdminDashboard onLogout={onLogout} />;
}

function ScanPage() {
  const nav = useNavigate();
  const { isAuthed } = useAdminAuth();

  useEffect(() => {
    if (!isAuthed) {
      nav("/login", { replace: true });
    }
  }, [isAuthed, nav]);

  if (!isAuthed) return null;
  return <QRScanner />;
}

function SettingsPage() {
  const nav = useNavigate();
  const { isAuthed } = useAdminAuth();

  useEffect(() => {
    if (!isAuthed) {
      nav("/login", { replace: true });
    }
  }, [isAuthed, nav]);

  if (!isAuthed) return null;
  return <Settings />;
}

function TurfSlotManagerPage() {
  const nav = useNavigate();
  const { isAuthed } = useAdminAuth();

  useEffect(() => {
    if (!isAuthed) {
      nav("/login", { replace: true });
    }
  }, [isAuthed, nav]);

  if (!isAuthed) return null;
  return <TurfSlotManager />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/turf/:turfId" element={<TurfSlotManagerPage />} />
          <Route path="/admin/scan" element={<ScanPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
