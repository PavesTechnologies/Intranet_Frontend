import React, { useEffect, useRef, useState } from "react";

import { useLocation, useNavigate } from "react-router-dom";

import {
  LogOut,
  User,
  Menu,
  X,
  Eye,
  EyeOff,
  KeyRound,
  ChevronDown,
  Building2,
  Landmark,
  Check,
} from "lucide-react";

import { useAuth } from "../../contexts/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import { FINANCE_ALL_ROLES } from "../../config/sidebarConfig";
import { APPLICATIONS, isFinanceEnabled } from "../../utils/applicationRoutes";

import Modal from "../Modal/modal";
import TourCenter from "../Tour/TourCenter";
import GlobalSearch from "../GlobalSearch/GlobalSearch";

import ExpenseNotificationBell from "../../pages/expense-management/components/notifications/NotificationBell";

import AccountsPayableNotificationBell from "../../pages/accounts-payable/notifications/components/NotificationBell";

import api from "../../api/axiosInstance";
import { showStatusToast } from "../toastfy/toast";

const EMPTY_PW_FORM = { newPassword: "", confirmPassword: "" };
const EMPTY_SHOW_PW = { current: false, new: false, confirm: false };

const Header = ({ onToggleSidebar, isSidebarOpen, activeApplication }) => {
  const navigate = useNavigate();
  // The notification bell belongs to Expense Management only.
  const isExpenseManagement = useLocation().pathname.startsWith("/expense-management");
  const { user, logout, hasRole } = useAuth();

  const [employeeProfile, setEmployeeProfile] = useState(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  const [appSwitcherOpen, setAppSwitcherOpen] = useState(false);
  const appSwitcherRef = useRef(null);
  const financeEnabled = isFinanceEnabled();
  const canAccessFinance = financeEnabled && hasRole(FINANCE_ALL_ROLES);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwForm, setPwForm] = useState(EMPTY_PW_FORM);
  const [pwErrors, setPwErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [showPw, setShowPw] = useState(EMPTY_SHOW_PW);

  // user.name comes from the JWT's decoded claims (see AuthContext), which are
  // baked in at login and don't change until the token is reissued — so a
  // name edited in the employee profile won't show here until next login.
  // employeeProfile is fetched live from core-employee-details below, so it
  // reflects the current name immediately; prefer it whenever it's loaded.
  const liveName = employeeProfile
    ? `${employeeProfile.first_name || ""} ${employeeProfile.last_name || ""}`.trim()
    : "";
  const name = liveName || user?.name || user?.email || "User";
  const firstName = name.split(" ")[0];
  // Roles arrive as codes (e.g. "FINANCE_ADMIN"), either an array or a comma-separated
  // string — turn them into readable labels ("Finance Admin") for display under the name.
  const rawRoles = user?.roles || user?.role || [];
  const role =
    (Array.isArray(rawRoles) ? rawRoles : String(rawRoles).split(","))
      .map((r) =>
        String(r)
          .trim()
          .replace(/^ROLE_/i, "")
          .split(/[_\s]+/)
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(" ")
      )
      .filter(Boolean)
      .join(", ") || "User";


  const iconVariants = {
    hidden: { rotate: -15, opacity: 1, scale: 0.5 },
    visible: { rotate: 0, opacity: 1, scale: 1, transition: { duration: 0.25 } },
    exit: { rotate: 15, opacity: 1, scale: 0.5, transition: { duration: 0.25 } },
  };

  /* ── Fetch employee UUID for profile navigation ── */
  useEffect(() => {
    const fetchEmployeeProfile = async () => {
      try {
        const token = localStorage.getItem("token");
        if (!token) return;
        const res = await api.get(
          `${window.__APP_CONFIG__.EMPLOYEE_ONBOARDING_URL}/permanent-employee/core-employee-details/`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const employees = Array.isArray(res.data) ? res.data : res.data.data || [];
        // console.log("Logged in employee_id:", user?.employee_id);
        // console.log("API Response:", res.data);
        // console.log("Employees Array:", employees);
        const matched = employees.find(
          (emp) => String(emp.employee_id) === String(user?.employee_id)
        );
        // console.log("Matched Employee:", matched);
        setEmployeeProfile(matched);
      } catch (err) {
        console.error("Failed to fetch employee profile", err);
      }
    };
    if (user?.employee_id) fetchEmployeeProfile();
  }, [user]);

  /* ── Live-update the name after an edit on the profile page ──
     EmployeeProfileView.jsx dispatches this after every successful save,
     since it lives in a separate component tree and can't reach Header
     through props/state. Applies the event's own first/last name directly
     rather than re-fetching, so the header updates in the same tick as the
     profile page's banner instead of waiting on a second round trip. */
  useEffect(() => {
    const handleProfileUpdated = (e) => {
      console.log("[profile-update-event] Header received", e.detail, "| current user.employee_id =", user?.employee_id, "| current employeeProfile =", employeeProfile);
      if (String(e.detail?.employee_id) !== String(user?.employee_id)) return;
      setEmployeeProfile((prev) => (prev ? { ...prev, ...e.detail } : prev));
    };
    window.addEventListener("employee-profile-updated", handleProfileUpdated);
    return () => window.removeEventListener("employee-profile-updated", handleProfileUpdated);
  }, [user?.employee_id]);

  /* ── Close dropdowns on outside click ── */
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
      if (appSwitcherRef.current && !appSwitcherRef.current.contains(e.target)) {
        setAppSwitcherOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  /* ── Application Switcher: URL is the source of truth, this just navigates ── */
  const handleSelectApplication = (application) => {
    setAppSwitcherOpen(false);
    if (application === activeApplication) return;
    navigate(application === APPLICATIONS.FINANCE ? "/finance/dashboard" : "/dashboard");
  };

  /* ── Dropdown actions ── */
  const handleViewProfile = () => {
    // console.log("USER:", user);
    // console.log("EMPLOYEE PROFILE:", employeeProfile);

    setDropdownOpen(false);

    if (!employeeProfile?.employee_uuid) {
      // console.log("No employee UUID found");
      return;
    }

    navigate(`/employee-onboarding/employeeProfile/${employeeProfile.employee_uuid}`);
  };

  const handleOpenPasswordModal = () => {
    setDropdownOpen(false);
    setPwForm(EMPTY_PW_FORM);
    setPwErrors({});
    setShowPw(EMPTY_SHOW_PW);
    setShowPasswordModal(true);
  };

  const handleLogout = () => {
    setDropdownOpen(false);
    logout();
    navigate("/");
  };

  /* ── Change password ── */
  const validatePwForm = () => {
    const errors = {};
    // if (!pwForm.currentPassword) errors.currentPassword = "Current password is required";
    if (!pwForm.newPassword) errors.newPassword = "New password is required";
    else if (pwForm.newPassword.length < 8) errors.newPassword = "Password must be at least 8 characters";
    if (!pwForm.confirmPassword) errors.confirmPassword = "Please confirm your new password";
    else if (pwForm.newPassword !== pwForm.confirmPassword) errors.confirmPassword = "Passwords do not match";
    return errors;
  };

  const handlePasswordSubmit = async () => {
    const errors = validatePwForm();
    if (Object.keys(errors).length > 0) {
      setPwErrors(errors);
      return;
    }
    setSaving(true);
    try {
      await api.put(
        `${window.__APP_CONFIG__.USER_MANAGEMENT_URL}/auth/change-password`,
        { new_password: pwForm.newPassword, confirm_password: pwForm.confirmPassword },
        { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
      );
      showStatusToast("Password updated successfully", "success");
      setShowPasswordModal(false);
      setPwForm(EMPTY_PW_FORM);
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        "Failed to update password. Please check your current password.";
      showStatusToast(msg, "error");
    } finally {
      setSaving(false);
    }
  };

  const inputClass = (hasError) =>
    `w-full rounded-lg border px-3 py-2.5 pr-10 text-sm text-[#081534] outline-none transition-all ${hasError
      ? "border-red-400 bg-red-50 focus:border-red-500 focus:ring-2 focus:ring-red-100"
      : "border-[#e4e8f2] bg-[#fafbfd] focus:border-[#263383] focus:ring-2 focus:ring-[#263383]/10"
    }`;

  return (
    <>
      <header data-app-header className="bg-white border-b border-gray-200 px-5 py-2 sticky top-0 z-[50]">
        <div className="flex items-center gap-6">

          {/* ── Left: sidebar toggle + welcome ── */}
          <div className="flex min-w-0 flex-shrink items-center gap-4">
            <button
              data-tour="header-toggle"
              onClick={onToggleSidebar}
              className="flex flex-shrink-0 items-center justify-center p-2 rounded-md hover:bg-gray-100 transition-colors"
              title="Toggle Sidebar"
            >
              <AnimatePresence mode="wait" initial={true}>
                {isSidebarOpen ? (
                  <motion.div key="x" variants={iconVariants} initial="hidden" animate="visible" exit="exit">
                    <X className="h-5 w-5 text-gray-700" />
                  </motion.div>
                ) : (
                  <motion.div key="menu" variants={iconVariants} initial="hidden" animate="visible" exit="exit">
                    <Menu className="h-5 w-5 text-gray-700" />
                  </motion.div>
                )}
              </AnimatePresence>
            </button>

            <div data-tour="header-welcome" className="min-w-0">
              <h2 className="truncate text-1.5xl font-bold text-gray-900">Welcome back, {firstName}</h2>
              <p className="hidden truncate text-sm text-gray-600 2xl:block">
                Here's what's happening with your organization today.
              </p>
            </div>
          </div>

          {/* ── Global search icon (expands on click / Ctrl+Cmd+K), sits just left of the right-hand actions ── */}
          <div className="flex min-w-0 flex-1 justify-end">
            <GlobalSearch />
          </div>

          {/* ── Right: application switcher + notifications + profile ── */}
          <div className="flex flex-shrink-0 items-center space-x-4">
            {/* Expense Management notifications - unread badge, dropdown, live updates */}
            {isExpenseManagement && (
              <span data-tour="header-notifications" className="inline-flex">
                <ExpenseNotificationBell />
              </span>
            )}
            {/* Notification bell. Renders itself only inside Accounts Payable, where the
                notifications come from — see NotificationBell. */}
            <AccountsPayableNotificationBell />

            {/* Application Switcher — fully hidden when FINANCE_TOGGLE is off (public/config.js) */}
            {/* Guided tours — Tour Center (components/Tour) */}
            <TourCenter />

            {financeEnabled && (
            <div className="relative" ref={appSwitcherRef} data-tour="header-app-switcher">
              <button
                onClick={() => setAppSwitcherOpen((prev) => !prev)}
                className="flex items-center gap-2 cursor-pointer rounded-lg px-2 py-1.5 hover:bg-gray-100 transition-colors"
              >
                {activeApplication === APPLICATIONS.FINANCE ? (
                  <Landmark className="h-4 w-4 text-[#263383] flex-shrink-0" />
                ) : (
                  <Building2 className="h-4 w-4 text-[#263383] flex-shrink-0" />
                )}
                <span className="text-sm font-semibold text-gray-900 whitespace-nowrap">
                  {activeApplication === APPLICATIONS.FINANCE ? "Finance Management" : "Paves Intranet"}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-gray-400 transition-transform duration-200 ${appSwitcherOpen ? "rotate-180" : ""
                    }`}
                />
              </button>

              <AnimatePresence>
                {appSwitcherOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-56 bg-white rounded-xl border border-gray-200 overflow-hidden z-50"
                    style={{ boxShadow: "0 8px 24px rgba(8,21,52,0.12)" }}
                  >
                    <div className="py-1">
                      <button
                        onClick={() => handleSelectApplication(APPLICATIONS.INTRANET)}
                        className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-gray-700 hover:bg-[#f4f6fc] hover:text-[#263383] transition-colors"
                      >
                        <Building2 className="h-4 w-4 flex-shrink-0" />
                        <span className="flex-1 text-left">Paves Intranet</span>
                        {activeApplication === APPLICATIONS.INTRANET && (
                          <Check className="h-4 w-4 flex-shrink-0 text-[#263383]" />
                        )}
                      </button>

                      {canAccessFinance && (
                        <button
                          onClick={() => handleSelectApplication(APPLICATIONS.FINANCE)}
                          className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-gray-700 hover:bg-[#f4f6fc] hover:text-[#263383] transition-colors"
                        >
                          <Landmark className="h-4 w-4 flex-shrink-0" />
                          <span className="flex-1 text-left">Finance Management</span>
                          {activeApplication === APPLICATIONS.FINANCE && (
                            <Check className="h-4 w-4 flex-shrink-0 text-[#263383]" />
                          )}
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            )}

            {/* Profile dropdown */}
            <div className="relative pl-4 border-l border-gray-200" ref={dropdownRef} data-tour="header-profile">
              <button
                onClick={() => setDropdownOpen((prev) => !prev)}
                className="flex items-center gap-2 cursor-pointer rounded-lg px-2 py-1.5 hover:bg-gray-100 transition-colors"
              >
                <div className="h-8 w-8 bg-[#263383] rounded-full flex items-center justify-center flex-shrink-0">
                  <User className="h-4 w-4 text-white" />
                </div>
                <div className="hidden md:block text-left max-w-[160px]">
                  <p className="text-sm font-medium text-gray-900 leading-tight truncate">{name}</p>
                  <p className="text-xs text-gray-500 leading-tight truncate" title={role}>{role}</p>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-gray-400 hidden md:block transition-transform duration-200 ${dropdownOpen ? "rotate-180" : ""
                    }`}
                />
              </button>

              <AnimatePresence>
                {dropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-48 bg-white rounded-xl border border-gray-200 overflow-hidden z-50"
                    style={{ boxShadow: "0 8px 24px rgba(8,21,52,0.12)" }}
                  >
                    {/* <div className="px-4 py-3 border-b border-gray-100 bg-[#f4f6fc]">
                      <p className="text-xs font-bold text-[#081534] truncate">{name}</p>
                    </div> */}

                    <div className="py-1">
                      <button
                        onClick={handleViewProfile}
                        className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-gray-700 hover:bg-[#f4f6fc] hover:text-[#263383] transition-colors"
                      >
                        <Eye className="h-4 w-4 flex-shrink-0" />
                        View Profile
                      </button>

                      <button
                        onClick={handleOpenPasswordModal}
                        className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-gray-700 hover:bg-[#f4f6fc] hover:text-[#263383] transition-colors"
                      >
                        <KeyRound className="h-4 w-4 flex-shrink-0" />
                        Change Password
                      </button>

                      <div className="my-1 border-t border-gray-100" />

                      <button
                        onClick={handleLogout}
                        className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 transition-colors"
                      >
                        <LogOut className="h-4 w-4 flex-shrink-0" />
                        Logout
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

        </div>
      </header>

      {/* ══ Change Password Modal ══ */}
      <Modal
        isOpen={showPasswordModal}
        onClose={() => !saving && setShowPasswordModal(false)}
        title="Change Password"
        subtitle="Enter your current password and choose a new one"
        size="sm"
        animation="zoom"
        titleIcon={<KeyRound size={18} />}
        footer={
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowPasswordModal(false)}
              disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 bg-white border border-[#e4e8f2] hover:bg-[#f4f6fc] transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handlePasswordSubmit}
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-60 transition-opacity"
              style={{ background: "#263383" }}
            >
              {saving ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  Updating…
                </>
              ) : (
                "Update Password"
              )}
            </button>
          </div>
        }
      >
        <div className="space-y-4">

          <div className="hidden md:block text-left max-w-[180px]">
            <p className="text-sm font-medium text-gray-900 leading-tight truncate">{name}</p>
            {/* <p className="text-xs text-gray-500 line-clamp-1">{role}</p> */}
          </div>

          {/* New Password */}
          <div>
            <label className="block text-xs font-semibold text-[#081534] mb-1.5">
              New Password
            </label>
            <div className="relative">
              <input
                type={showPw.new ? "text" : "password"}
                value={pwForm.newPassword}
                onChange={(e) => {
                  setPwForm((prev) => ({ ...prev, newPassword: e.target.value }));
                  if (pwErrors.newPassword) setPwErrors((prev) => ({ ...prev, newPassword: "" }));
                }}
                placeholder="Enter new password"
                autoComplete="new-password"
                className={inputClass(!!pwErrors.newPassword)}
              />
              <button
                type="button"
                onClick={() => setShowPw((prev) => ({ ...prev, new: !prev.new }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#263383] transition-colors"
                tabIndex={-1}
              >
                {showPw.new ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {pwErrors.newPassword && (
              <p className="mt-1 text-xs text-red-500">{pwErrors.newPassword}</p>
            )}
          </div>

          {/* Confirm New Password */}
          <div>
            <label className="block text-xs font-semibold text-[#081534] mb-1.5">
              Confirm New Password
            </label>
            <div className="relative">
              <input
                type={showPw.confirm ? "text" : "password"}
                value={pwForm.confirmPassword}
                onChange={(e) => {
                  setPwForm((prev) => ({ ...prev, confirmPassword: e.target.value }));
                  if (pwErrors.confirmPassword) setPwErrors((prev) => ({ ...prev, confirmPassword: "" }));
                }}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                className={inputClass(!!pwErrors.confirmPassword)}
              />
              <button
                type="button"
                onClick={() => setShowPw((prev) => ({ ...prev, confirm: !prev.confirm }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#263383] transition-colors"
                tabIndex={-1}
              >
                {showPw.confirm ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {pwErrors.confirmPassword && (
              <p className="mt-1 text-xs text-red-500">{pwErrors.confirmPassword}</p>
            )}
          </div>

        </div>
      </Modal>
    </>
  );
};

export default Header;
