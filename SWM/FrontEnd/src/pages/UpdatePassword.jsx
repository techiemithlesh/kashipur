import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { FaCheckCircle, FaEye, FaEyeSlash, FaLock, FaRegCircle, FaSignOutAlt } from "react-icons/fa";
import { loginChangePassApi, logoutApi } from "../api/endpoints";
import { clearAuth, getLoginType, getToken, getUserDetails } from "../utils/auth";

const rulesFor = (password = "") => [
  { label: "At least 6 characters", ok: password.length >= 6 },
  { label: "One uppercase letter (A-Z)", ok: /[A-Z]/.test(password) },
  { label: "One lowercase letter (a-z)", ok: /[a-z]/.test(password) },
  { label: "One number (0-9)", ok: /\d/.test(password) },
  { label: "One special character (@$!%*#?&)", ok: /[@$!%*#?&]/.test(password) },
];

function PasswordField({ label, name, value, onChange, error, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <div className={`flex items-center rounded-lg border bg-white px-3 focus-within:ring-2 ${error ? "border-red-400 focus-within:ring-red-100" : "border-slate-300 focus-within:border-emerald-600 focus-within:ring-emerald-100"}`}>
        <input
          type={show ? "text" : "password"}
          name={name}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          className="w-full bg-transparent py-2.5 text-sm text-slate-900 outline-none"
        />
        <button type="button" onClick={() => setShow((s) => !s)} className="p-1 text-slate-500 hover:text-slate-800" aria-label={show ? "Hide password" : "Show password"}>
          {show ? <FaEyeSlash /> : <FaEye />}
        </button>
      </div>
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

export default function UpdatePassword() {
  const navigate = useNavigate();
  const token = getToken();
  const user = getUserDetails() || {};
  const loginPath = getLoginType() === "mobile" ? "/login/mobile" : "/login";

  const [form, setForm] = useState({ oldPassword: "", newPassword: "", conformPassword: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const rules = rulesFor(form.newPassword);

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((er) => ({ ...er, [name]: null, form: null }));
  };

  const goToLogin = () => {
    clearAuth();
    navigate(loginPath, { replace: true });
  };

  const logout = async () => {
    try {
      await axios.post(logoutApi, {}, { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      // session may already be gone
    }
    goToLogin();
  };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.oldPassword) next.oldPassword = "Enter your current password";
    if (!rules.every((r) => r.ok)) next.newPassword = "New password does not meet all the rules below";
    if (form.newPassword && form.newPassword === form.oldPassword) next.newPassword = "New password must be different from the current password";
    if (form.conformPassword !== form.newPassword) next.conformPassword = "Passwords do not match";
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }

    setSaving(true);
    try {
      const res = await axios.post(loginChangePassApi, form, { headers: { Authorization: `Bearer ${token}` } });
      if (res?.data?.status) {
        toast.success("Password updated. Please log in with your new password.");
        goToLogin();   // the API ends all sessions after a password change
      } else {
        const apiErrors = res?.data?.errors || {};
        setErrors({ ...apiErrors, form: res?.data?.message || "Password could not be updated." });
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        goToLogin();
        return;
      }
      setErrors({ form: err?.response?.data?.message || "Password could not be updated." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-800 px-6 py-6 text-white">
          <div className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-white/10"><FaLock /></div>
          <h1 className="text-xl font-bold">Update your password</h1>
          <p className="mt-1 text-sm text-emerald-50/85">
            {user?.name ? `${user.name}, your` : "Your"} password has expired. Set a new password to continue using the application.
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4 px-6 py-6" noValidate>
          {errors.form && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{errors.form}</p>}

          <PasswordField label="Current password" name="oldPassword" value={form.oldPassword} onChange={onChange} error={errors.oldPassword} autoComplete="current-password" />
          <p className="-mt-2 text-xs text-slate-500">Use the password you just logged in with.</p>

          <PasswordField label="New password" name="newPassword" value={form.newPassword} onChange={onChange} error={errors.newPassword} autoComplete="new-password" />
          <ul className="space-y-1 text-xs">
            {rules.map((r) => (
              <li key={r.label} className={`flex items-center gap-2 ${r.ok ? "text-emerald-700" : "text-slate-500"}`}>
                {r.ok ? <FaCheckCircle /> : <FaRegCircle />} {r.label}
              </li>
            ))}
            <li className="flex items-center gap-2 text-slate-500"><FaRegCircle /> Must not be the default password</li>
          </ul>

          <PasswordField label="Confirm new password" name="conformPassword" value={form.conformPassword} onChange={onChange} error={errors.conformPassword} autoComplete="new-password" />

          <button type="submit" disabled={saving} className="w-full rounded-lg bg-emerald-700 py-2.5 font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
            {saving ? "Updating…" : "Update password"}
          </button>
          <button type="button" onClick={logout} className="mx-auto flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-800">
            <FaSignOutAlt /> Log out
          </button>
        </form>
      </div>
    </main>
  );
}
