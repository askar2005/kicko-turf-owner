import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { clearOwnerAuth, getValidOwnerProfile } from "../lib/auth";
import { apiUrl, BRAND_NAME } from "../lib/turfConfig";

interface AdminProfile {
  id: string;
  name: string;
  email: string;
  mobile: string;
  role?: string;
  token?: string;
}

interface LoginProps {
  onAdminLoginSuccess: (admin: AdminProfile) => void;
}

export default function Login({ onAdminLoginSuccess }: LoginProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  // Forgot password states
  const [forgotStep, setForgotStep] = useState<'none' | 'email' | 'reset'>('none');
  const [forgotOtp, setForgotOtp] = useState(["", "", "", ""]);
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    if (!getValidOwnerProfile()) {
      clearOwnerAuth();
    }
  }, []);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (loading) return;
    setError(null);

    if (!email.trim() || !password.trim()) {
      setError("Please enter your email and password.");
      return;
    }

    try {
      setLoading(true);

      const res = await fetch(apiUrl("/api/auth/owner/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password })
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 401 || res.status === 400) {
          throw new Error("Invalid email or password.");
        }
        if (res.status === 403) {
          throw new Error(`This account is not authorized to manage ${BRAND_NAME}.`);
        }
        throw new Error(data.error || "Unable to connect to the server. Please try again.");
      }

      if (String(data.role || '').toLowerCase() !== 'owner') {
        throw new Error(`This account is not authorized to manage ${BRAND_NAME}.`);
      }

      onAdminLoginSuccess(data);
    } catch (err: any) {
      console.error("[Owner Login] Error:", err);
      setError(err?.message || "Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendForgotOtp = async () => {
    if (loading) return;
    setError(null);
    if (!email.trim()) {
      setError("Please enter your email");
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(apiUrl("/api/auth/forgot-password/send-otp"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), role: "owner" })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to send OTP");
      setDevOtpHint(data.devOtp ? String(data.devOtp) : null);
      setForgotStep("reset");
    } catch (err: any) {
      console.error("[Owner Forgot OTP] Error:", err);
      setError(err?.message || "Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (loading) return;
    setError(null);
    const enteredOtp = forgotOtp.join('');
    if (enteredOtp.length < 4 || !newPassword.trim()) {
      setError("Please fill all details");
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(apiUrl("/api/auth/forgot-password/reset"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), otp: enteredOtp, newPassword, role: "owner" })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to reset password");

      setForgotStep("none");
      setPassword("");
      setForgotOtp(["", "", "", ""]);
      setNewPassword("");
      setError("Password reset successfully. Please sign in.");
    } catch (err: any) {
      console.error("[Owner Reset Password] Error:", err);
      setError(err?.message || "Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-rose-50 via-teal-50 to-indigo-50 flex items-center justify-center p-6 font-sans">
      <div className="w-full max-w-lg rounded-3xl bg-white/80 backdrop-blur-md border border-white/60 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8 sm:p-10">
        <div className="flex flex-col items-center gap-3 mb-10 text-center">
          <div className="h-16 w-16 rounded-2xl bg-teal-100/50 flex items-center justify-center mb-2 shadow-sm border border-teal-50">
            <div className="h-8 w-8 rounded-xl bg-teal-400/80" />
          </div>
          <h1 className="text-3xl font-serif text-slate-800 tracking-tight">
            {forgotStep !== 'none' ? "Reset Password" : `${BRAND_NAME} Owner Login`}
          </h1>
          <p className="text-slate-500 text-sm">
            {forgotStep === 'email' ? "Enter your email to receive a reset code" :
              forgotStep === 'reset' ? "Enter the verification code and new password" :
                `Sign in to access ${BRAND_NAME} Workspace`}
          </p>
        </div>

        {forgotStep === 'email' ? (
          <div className="space-y-5">
            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5 ml-1">Email ID</label>
              <input
                className="w-full rounded-2xl bg-white border border-slate-200 text-slate-800 px-4 py-3.5 outline-none focus:ring-2 focus:ring-rose-200 transition-all shadow-sm"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@email.com"
                type="email"
              />
            </div>
            {error && <p className="text-rose-500 text-sm mt-1 ml-1 font-medium">{error}</p>}
            <button
              type="button"
              className="mt-6 w-full rounded-full bg-teal-500 hover:bg-teal-600 text-white font-medium py-3.5 transition-all shadow-md hover:shadow-lg disabled:opacity-60"
              onClick={handleSendForgotOtp}
              disabled={loading}
            >
              {loading ? "Sending..." : "Send Reset Code"}
            </button>
            <p className="text-sm text-center text-slate-500 mt-4 cursor-pointer hover:underline" onClick={() => setForgotStep('none')}>
              Back to Sign In
            </p>
          </div>
        ) : forgotStep === 'reset' ? (
          <div className="space-y-5">
            <p className="text-slate-600 text-sm font-medium text-center mb-4">
              We've sent a code to <span className="font-bold">{email}</span>.
            </p>
            {devOtpHint && (
              <p className="text-xs text-teal-700 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2 text-center font-medium">
                Dev Mode OTP: <span className="font-bold tracking-widest">{devOtpHint}</span>
              </p>
            )}
            <div className="flex justify-center gap-3 mb-6">
              {forgotOtp.map((digit, idx) => (
                <input
                  key={idx}
                  id={`forgot-otp-${idx}`}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  className="w-12 h-14 rounded-2xl bg-white border border-slate-200 text-slate-800 text-2xl font-bold text-center outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 transition-all shadow-sm"
                  value={digit}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.length > 1) return;
                    const newOtp = [...forgotOtp];
                    newOtp[idx] = val;
                    setForgotOtp(newOtp);
                    if (val && idx < 3) document.getElementById(`forgot-otp-${idx + 1}`)?.focus();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Backspace' && !forgotOtp[idx] && idx > 0) {
                      document.getElementById(`forgot-otp-${idx - 1}`)?.focus();
                    }
                  }}
                />
              ))}
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5 ml-1">New Password</label>
              <input
                className="w-full rounded-2xl bg-white border border-slate-200 text-slate-800 px-4 py-3.5 outline-none focus:ring-2 focus:ring-rose-200 transition-all shadow-sm"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                type="password"
              />
            </div>
            {error && <p className="text-rose-500 text-sm mt-1 ml-1 font-medium">{error}</p>}
            <button
              type="button"
              className="mt-6 w-full rounded-full bg-teal-500 hover:bg-teal-600 text-white font-medium py-3.5 transition-all shadow-md hover:shadow-lg disabled:opacity-60"
              onClick={handleResetPassword}
              disabled={loading || forgotOtp.some(d => !d)}
            >
              {loading ? "Resetting..." : "Reset Password"}
            </button>
            <p className="text-sm text-center text-slate-500 mt-4 cursor-pointer hover:underline" onClick={() => setForgotStep('email')}>
              Back
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5 ml-1">Owner Email / Login ID</label>
              <input
                className="w-full rounded-2xl bg-white border border-slate-200 text-slate-800 px-4 py-3.5 outline-none focus:ring-2 focus:ring-rose-200 transition-all shadow-sm"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@email.com"
                type="email"
                autoComplete="username"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1.5">
                <label className="text-sm font-medium text-slate-700 ml-1">Password</label>
                <button
                  type="button"
                  onClick={() => { setError(null); setForgotStep('email'); }}
                  className="text-xs text-teal-600 font-medium hover:underline"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <input
                  className="w-full rounded-2xl bg-white border border-slate-200 text-slate-800 px-4 py-3.5 pr-12 outline-none focus:ring-2 focus:ring-rose-200 transition-all shadow-sm"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {error && (
              <p className={`text-sm mt-1 ml-1 font-medium ${error.includes('successfully') ? 'text-teal-600' : 'text-rose-500'}`}>
                {error}
              </p>
            )}

            <button
              type="submit"
              className="mt-6 w-full rounded-full bg-teal-500 hover:bg-teal-600 text-white font-medium py-3.5 transition-all shadow-md hover:shadow-lg disabled:opacity-60"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
