import React, { useState, useRef, useEffect } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  FolderKanban,
  Calendar,
  Clock,
  PlaneTakeoff,
  ChevronDown,
  ChevronRight,
  Handshake,
  UserCog2,
  AlertCircle,
  Briefcase,
  ScanSearch,
  Receipt
} from "lucide-react";

import { useAuth } from "../../contexts/AuthContext";
import { EO_SUBMENU, XMS_SUBMENU, AP_SUBMENU, TS_SUBMENU, ROLES } from "../../config/sidebarConfig";
import {
  userManagementSubmenu,
  getArSubmenu,
  getAirsSubmenu,
  getResourceManagementSubmenu,
  canSeeAccountReceivable,
  AIRS_ACCESS_ROLES,
  isArMenuItemActive,
  findActiveArCategory,
} from "../../config/navigationMenus";
import { filterMenuByRole } from "../../utils/sidebarPermissions";
import useXmsSidebarAlerts from "../../pages/expense-management/hooks/useXmsSidebarAlerts";
import ArModuleIcon from "../icons/ArModuleIcon";
import ApModuleIcon from "../icons/ApModuleIcon";
import { AP_ALL_ROLES } from "../../pages/accounts-payable/constants/apRoles";
import { AP_MANAGEMENT_ANY } from "../../pages/accounts-payable/constants/paymentTerms";
import { APPLICATIONS } from "../../utils/applicationRoutes";
// import AIRSLogo from "../icons/AIRSLogo";

const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  {
    name: "Projects",
    href: "/projects",
    tourId: "nav-projects",
    icon: FolderKanban,
    allowedRoles: ["Project_Manager", "General", "Tester"],
  },
  { name: "Leave Management", href: "/leave-management", icon: PlaneTakeoff, tourId: "nav-leave" },
  // Timesheets is rendered separately as a flyout (TS_SUBMENU), like Expense Management.
  // { name: "Calendar", href: "/calendar", icon: Calendar },
  // { name: "Employee Exit", href: "/employee-exit", icon: AlertCircle },
];

// EO_SUBMENU is now config-driven from src/config/sidebarConfig.js.
// filterMenuByRole() trims it to only the items allowed for the current user's roles.

const Sidebar = ({ isCollapsed, activeApplication = APPLICATIONS.INTRANET }) => {
  const isIntranet = activeApplication === APPLICATIONS.INTRANET;
  const isFinance = activeApplication === APPLICATIONS.FINANCE;
  const location = useLocation();
  const navigate = useNavigate();
  const { user, hasRole, hasAnyPermission } = useAuth();

  // Filter main navigation based on allowedRoles
  const filteredNavigation = navigation.filter((item) => {
    if (!item.allowedRoles) return true;

    // Standard check
    const isAllowed = hasRole(item.allowedRoles);
    if (!isAllowed) return false;

    // Special logic for Projects to handle the "General" role commonality
    if (item.name === "Projects") {
      const userRoles = user?.roles?.map((r) => r.toUpperCase()) || [];

      // Show Projects if user has GENERAL or PROJECT_MANAGER
      if (
        userRoles.includes("GENERAL") ||
        userRoles.includes("PROJECT_MANAGER")
      ) {
        return true;
      }

      return false;
    }
  });

  // Role-filtered EO submenu — recomputed whenever the component re-renders with a new user
  const filteredEoSubmenu = filterMenuByRole(EO_SUBMENU, hasRole);

  // Role-filtered Expense Management (XMS) submenu
  const filteredXmsSubmenu = filterMenuByRole(XMS_SUBMENU, hasRole);
  // Warnings beside XMS menu items (e.g. an overdue advance blocking new requests); each links to the record itself.
  // Re-checked on every Expense Management page, so settling the advance clears it on the next page.
  const xmsAlerts = useXmsSidebarAlerts(
    isFinance && filteredXmsSubmenu.length > 0,
    location.pathname.startsWith("/expense-management") ? location.pathname : "outside"
  );
  const xmsAlertCount = Math.max(0, ...Object.values(xmsAlerts).map((a) => a.count || 0));

  // Timesheets submenu: team rows need APPROVE_TIMESHEET / VIEW_FINANCE_REPORT.
  const filteredTsSubmenu = filterMenuByRole(TS_SUBMENU, hasRole, hasAnyPermission);

  // Role- and permission-filtered Accounts Payable (AP) submenu — Invoice Management/Payments
  // additionally require INVOICE_VIEW (see sidebarConfig.js), the rest are role-only.
  const filteredApSubmenu = filterMenuByRole(AP_SUBMENU, hasRole, hasAnyPermission);

  // Role checks
  const isAdmin = hasRole(["ADMIN"]);
  const isSuperAdmin = hasRole(["SUPER_ADMIN"]);
  // Account Receivable visibility + Maker-Checker submenu split: see config/navigationMenus.js.
  const canSeeAr = canSeeAccountReceivable(hasRole);
  const arSubmenu = getArSubmenu(hasRole);
  // Where clicking the Account Receivable item itself goes, collapsed or not.
  // A Finance Executive lands on Project Billing Setup, their starting point;
  // everyone else lands on the first entry of their own AR submenu, so the
  // destination always exists and is always one they are allowed to open.
  // Without this the item only opened its flyout on hover and a click did
  // nothing, despite the cursor saying otherwise.
  const arLandingPath = hasRole([ROLES.FINANCE_EXECUTIVE])
    ? "/account-receivable/project-billing-setup/overview"
    : arSubmenu[0]?.to || "/account-receivable";
  // Whole-module gate: unlike EO/XMS (which have no top-level gate because at least one of
  // their items has no allowedRoles), AP must stay fully invisible outside AP_ALL_ROLES —
  // same requirement as Account Receivable's isSuperAdmin gate below.
  // Management users (CEO / Chief Product Officer) hold a management permission but no AP role.
  const isApUser = hasRole(AP_ALL_ROLES) || hasAnyPermission(AP_MANAGEMENT_ANY);
  const isRM = hasRole(["RESOURCE_MANAGER"]);
  const isPM = hasRole(["PROJECT_MANAGER"]);
  const isDM = hasRole(["DELIVERY_MANAGER"]);
  const isGeneral = hasRole(["GENERAL"]);
  // Admin with no Resource Manager / Delivery Manager role — skip the
  // Resource Management submenu and jump straight to Client Management.
  const isAdminOnly = isAdmin && !isRM && !isDM;
  const airsRBACAccess = hasRole(AIRS_ACCESS_ROLES);
  // Per-role AI Screening menu (HR_ADMIN / RECRUITER / HIRING_MANAGER / plain HR): see config/navigationMenus.js.
  const filteredAirsSubmenu = getAirsSubmenu(hasRole);

  // State for User Management Hover
  const [userHovered, setUserHovered] = useState(false);
  const userManagementRef = useRef(null);

  const [eoHovered, setEoHovered] = useState(false);
  const eoRef = useRef(null);

  const [xmsHovered, setXmsHovered] = useState(false);
  const xmsRef = useRef(null);

  const [tsHovered, setTsHovered] = useState(false);
  const tsRef = useRef(null);

  // State for Resource Management Hover (NEW)
  const [rmHovered, setRmHovered] = useState(false);
  const rmRef = useRef(null);

  // State for AI Screening Hover
  const [airsHovered, setAirsHovered] = useState(false);
  const airsRef = useRef(null);

  const [arHovered, setArHovered] = useState(false);
  const arRef = useRef(null);

  const [apHovered, setApHovered] = useState(false);
  const apRef = useRef(null);

  const [submenuTop, setSubmenuTop] = useState(0);
  const hoverTimeout = useRef(null);
  const [childMenu, setChildMenu] = useState(null);
  const [childMenuOwner, setChildMenuOwner] = useState(null);
  const [childTop, setChildTop] = useState(0);
  const [childLeft, setChildLeft] = useState(null);
  // Which first-level row opened the second-level flyout (AR: expanded state, accessible name, focus return).
  const [childMenuLabel, setChildMenuLabel] = useState(null);
  const childMenuRef = useRef(null);
  const arFlyoutRef = useRef(null);
  const arRowRefs = useRef({});
  // Bumped each time the AR flyout opens, so the active category's pages open with it.
  const [arOpenTick, setArOpenTick] = useState(0);
  const parentHoverRef = useRef(false);
  const childHoverRef = useRef(false);
  const closeTimerRef = useRef(null);

  const closeAllSubmenus = () => {
    setUserHovered(false);
    setRmHovered(false);
    setEoHovered(false);
    setAirsHovered(false);
    setArHovered(false);
    setXmsHovered(false);
    setTsHovered(false);
    setApHovered(false);
    setChildMenu(null);
    setChildMenuOwner(null);
  };


  // Keeps a hover flyout on-screen: anchors to the trigger's top when there's
  // room below, otherwise anchors its bottom to the viewport (flips upward).
  const MENU_ITEM_HEIGHT = 32; // py-2 + text-xs row
  const MENU_VERTICAL_PADDING = 20;
  const VIEWPORT_MARGIN = 8;

  // The sticky top header paints over the sidebar, so a flyout must start below it
  // or its first items are hidden behind the header.
  const getFlyoutMinTop = () => {
    const header = document.querySelector("[data-app-header]");
    const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
    return Math.max(VIEWPORT_MARGIN, headerBottom + 4);
  };

  const computeSubmenuTop = (triggerRect, itemCount) => {
    const minTop = getFlyoutMinTop();
    // A menu taller than the visible area is capped (max-height + scroll on the flyout), so it starts at minTop.
    const menuHeight = Math.min(
      itemCount * MENU_ITEM_HEIGHT + MENU_VERTICAL_PADDING,
      window.innerHeight - minTop - VIEWPORT_MARGIN
    );
    const spaceBelow = window.innerHeight - triggerRect.top;

    if (triggerRect.top >= minTop && spaceBelow >= menuHeight + VIEWPORT_MARGIN) {
      return triggerRect.top;
    }

    return Math.max(minTop, window.innerHeight - menuHeight - VIEWPORT_MARGIN);
  };

  // Position + height cap: the flyout never runs past the bottom of the screen; extra items scroll.
  const flyoutStyle = (top) => ({
    top: `${top}px`,
    maxHeight: `calc(100vh - ${Math.max(0, top)}px - ${VIEWPORT_MARGIN}px)`,
  });

  // --- Handlers for User Management ---
  const handleUserMouseEnter = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    closeAllSubmenus();
    if (userManagementRef.current) {
      const rect = userManagementRef.current.getBoundingClientRect();
      setSubmenuTop(computeSubmenuTop(rect, userManagementSubmenu.length));
    }
    setUserHovered(true);
  };

  const handleUserMouseLeave = () => {
    hoverTimeout.current = setTimeout(() => {
      setUserHovered(false);
    }, 200);
  };

  const SUBMENU_MIN_WIDTH = 220;

  const openChildMenu = (item, el, owner) => {
    const rect = el.getBoundingClientRect();
    setChildTop(computeSubmenuTop(rect, item.children.length) + 4);
    // Open right beside the hovered row so the pointer never crosses a gap between the two flyouts.
    // AR: kept inside the viewport on narrow screens.
    const left = rect.right + 4;
    setChildLeft(owner === "ar" ? Math.max(VIEWPORT_MARGIN, Math.min(left, window.innerWidth - SUBMENU_MIN_WIDTH - VIEWPORT_MARGIN)) : left);
    setChildMenu(item.children);
    setChildMenuOwner(owner);
    setChildMenuLabel(item.label);
  };

  const handleParentHover = (item, e, owner = "eo") => {
    cancelClose();

    parentHoverRef.current = true;

    if (item.children) {
      openChildMenu(item, e.currentTarget, owner);
    } else {
      setChildMenu(null);
      setChildMenuOwner(null);
    }
  };

  const handleParentLeave = () => {
    setTimeout(() => {
      if (!childHoverRef.current) {
        setChildMenu(null);
        setChildMenuOwner(null);
      }
    }, 150);
  };
  const cancelClose = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    cancelClose();

    closeTimerRef.current = setTimeout(() => {
      if (!parentHoverRef.current && !childHoverRef.current) {
        setChildMenu(null);
        setChildMenuOwner(null);
        setEoHovered(false);
        setArHovered(false);
        setXmsHovered(false);
        setTsHovered(false);
        setApHovered(false);
      }
    }, 260); // slightly higher = smoother
  };

  // --- Handlers for Resource Management (NEW) ---
  const handleRmMouseEnter = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    closeAllSubmenus();
    if (rmRef.current) {
      const rect = rmRef.current.getBoundingClientRect();
      setSubmenuTop(computeSubmenuTop(rect, resourceManagementItems.length));
    }
    setRmHovered(true);
  };

  const handleRmMouseLeave = () => {
    hoverTimeout.current = setTimeout(() => {
      setRmHovered(false);
    }, 200);
  };

  const handleEoMouseEnter = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    closeAllSubmenus();
    if (eoRef.current) {
      const rect = eoRef.current.getBoundingClientRect();
      setSubmenuTop(computeSubmenuTop(rect, filteredEoSubmenu.length));
    }
    setEoHovered(true);
  };

  const handleEoMouseLeave = () => {
    parentHoverRef.current = false;
    scheduleClose();
  };

  const handleXmsMouseEnter = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    closeAllSubmenus();
    if (xmsRef.current) {
      const rect = xmsRef.current.getBoundingClientRect();
      setSubmenuTop(computeSubmenuTop(rect, filteredXmsSubmenu.length));
    }
    setXmsHovered(true);
  };

  const handleXmsMouseLeave = () => {
    parentHoverRef.current = false;
    scheduleClose();
  };

  const tsRowCount = filteredTsSubmenu.length;

  const handleTsMouseEnter = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    closeAllSubmenus();
    if (tsRef.current) {
      const rect = tsRef.current.getBoundingClientRect();
      setSubmenuTop(computeSubmenuTop(rect, tsRowCount));
    }
    parentHoverRef.current = true;
    setTsHovered(true);
  };

  const handleTsMouseLeave = () => {
    parentHoverRef.current = false;
    scheduleClose();
  };

  const isTimesheetPath =
    location.pathname.startsWith("/timesheet") || location.pathname === "/managerapproval";

  // --- Handlers for AI Screening ---
  const handleAirsMouseEnter = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    closeAllSubmenus();
    if (airsRef.current) {
      const rect = airsRef.current.getBoundingClientRect();
      setSubmenuTop(computeSubmenuTop(rect, filteredAirsSubmenu.length));
    }
    setAirsHovered(true);
  };

  const handleAirsMouseLeave = () => {
    hoverTimeout.current = setTimeout(() => {
      setAirsHovered(false);
    }, 200);
  };

  const handleArMouseEnter = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    closeAllSubmenus();
    if (arRef.current) {
      const rect = arRef.current.getBoundingClientRect();
      setSubmenuTop(computeSubmenuTop(rect, arSubmenu.length));
    }
    setArHovered(true);
    setArOpenTick((t) => t + 1);
  };

  const closeArMenus = () => {
    cancelClose();
    parentHoverRef.current = false;
    childHoverRef.current = false;
    setArHovered(false);
    setChildMenu(null);
    setChildMenuOwner(null);
  };

  const isArCategoryExpanded = (item) => childMenuOwner === "ar" && Boolean(childMenu) && childMenuLabel === item.label;

  // Click (or Enter / Space) on a category: open its pages, or collapse them when already open. One at a time.
  const toggleArCategory = (item, el) => {
    cancelClose();
    if (isArCategoryExpanded(item)) {
      setChildMenu(null);
      setChildMenuOwner(null);
    } else {
      parentHoverRef.current = true;
      openChildMenu(item, el, "ar");
    }
  };

  const focusFirstChildLink = () =>
    requestAnimationFrame(() => childMenuRef.current?.querySelector("a")?.focus());

  const handleArTriggerKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
      e.preventDefault();
      if (!arHovered) handleArMouseEnter();
      requestAnimationFrame(() => arFlyoutRef.current?.querySelector("a, button")?.focus());
    } else if (e.key === "Escape") {
      closeArMenus();
    }
  };

  const handleArCategoryKeyDown = (item, e) => {
    if (e.key === "ArrowRight" && item.children) {
      e.preventDefault();
      if (!isArCategoryExpanded(item)) openChildMenu(item, e.currentTarget, "ar");
      focusFirstChildLink();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const rows = [...(arFlyoutRef.current?.querySelectorAll("[data-ar-row]") || [])];
      const i = rows.indexOf(e.currentTarget);
      rows[(i + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]?.focus();
    } else if (e.key === "Escape" || e.key === "ArrowLeft") {
      e.preventDefault();
      if (childMenuOwner === "ar" && childMenu) {
        setChildMenu(null);
        setChildMenuOwner(null);
      } else {
        closeArMenus();
        arRef.current?.querySelector("[data-ar-trigger]")?.focus();
      }
    }
  };

  // Second-level flyout (AR): Escape / ArrowLeft returns to the category that opened it.
  const handleArChildKeyDown = (e) => {
    if (childMenuOwner !== "ar") return;
    if (e.key === "Escape" || e.key === "ArrowLeft") {
      e.preventDefault();
      const label = childMenuLabel;
      setChildMenu(null);
      setChildMenuOwner(null);
      arRowRefs.current[label]?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const links = [...(childMenuRef.current?.querySelectorAll("a") || [])];
      const i = links.indexOf(document.activeElement);
      links[(i + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length]?.focus();
    }
  };

  const activeArCategory = findActiveArCategory(arSubmenu, location.pathname);

  // Opening the AR flyout also opens the category of the page being viewed (direct URL, refresh, or moving between its pages).
  useEffect(() => {
    if (!arHovered || !activeArCategory?.children) return;
    const el = arRowRefs.current[activeArCategory.label];
    if (el) openChildMenu(activeArCategory, el, "ar");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arOpenTick]);

  // Click outside the AR flyouts closes them (hover already closes them on mouse leave).
  useEffect(() => {
    if (!arHovered) return undefined;
    const onDown = (e) => {
      const inside = [arRef.current, childMenuRef.current].some((el) => el && el.contains(e.target));
      if (!inside) closeArMenus();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arHovered]);

  const handleArMouseLeave = () => {
    parentHoverRef.current = false;
    scheduleClose();
  };

  // --- Handlers for Accounts Payable ---
  const handleApMouseEnter = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    closeAllSubmenus();
    if (apRef.current) {
      const rect = apRef.current.getBoundingClientRect();
      setSubmenuTop(computeSubmenuTop(rect, filteredApSubmenu.length));
    }
    setApHovered(true);
  };

  // Same close logic as AR: the flyout stays open while the pointer is on it or on a section's pages.
  const handleApMouseLeave = () => {
    parentHoverRef.current = false;
    scheduleClose();
  };

  // A section is highlighted while one of its pages is open.
  const isApItemActive = (item) =>
    (item.children || [item]).some((c) => location.pathname === c.to || location.pathname.startsWith(`${c.to}/`));

  // Only shown while the flyout that opened it is open.
  const childMenuOpen = { eo: eoHovered, ar: arHovered, xms: xmsHovered, ap: apHovered }[childMenuOwner] ?? Boolean(childMenuOwner);

  const resourceManagementItems = getResourceManagementSubmenu(hasRole);

  useEffect(() => {
    setUserHovered(false);
    setRmHovered(false);
    setEoHovered(false);
    setAirsHovered(false);
    setArHovered(false);
    setXmsHovered(false);
    setTsHovered(false);
    setApHovered(false);
    // a second-level menu must close with its parent, or it is left floating over the new page
    setChildMenu(null);
    setChildMenuOwner(null);
    parentHoverRef.current = false;
    childHoverRef.current = false;
  }, [location.pathname]);


  return (
    <aside
      data-tour="sidebar"
      className={`fixed top-0 left-0 h-screen bg-[#081534] text-white flex flex-col z-50 transition-all duration-300 ${isCollapsed ? "w-20" : "w-64"
        } border-r border-[#0f1a3a]`}
    >
      {/* Branding */}
      <div className="p-6 border-b border-[#0f1a3a] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="Logo" className="h-10 w-10 shrink-0" />
          {!isCollapsed && (
            <div>
              <h1 className="text-base font-bold leading-none">Paves Tech</h1>
              <p className="text-xs text-gray-400 mt-1">Enterprise App</p>
            </div>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 scrollbar-hide">
        <style>{`
          .scrollbar-hide::-webkit-scrollbar {
            display: none;
          }
          .scrollbar-hide {
            -ms-overflow-style: none;
            scrollbar-width: none;
          }
        `}</style>

        {/* data-tour="..." attributes are anchors for the guided tours (components/Tour/tours.js). */}
        <ul className="space-y-1" data-tour="sidebar-nav">
          {isIntranet && (
            <li data-tour="nav-dashboard">
              <Link
                to="/dashboard"
                onMouseEnter={closeAllSubmenus}
                className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium transition-all duration-200 ${location.pathname === "/dashboard"
                  ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                  : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                  }`}
                title={isCollapsed ? "Dashboard" : ""}
              >
                <LayoutDashboard className="h-5 w-5 shrink-0" />
                {!isCollapsed && <span>Dashboard</span>}
              </Link>
            </li>
          )}

          {isFinance && (
            <li data-tour="nav-dashboard">
              <Link
                to="/finance/dashboard"
                onMouseEnter={closeAllSubmenus}
                className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium transition-all duration-200 ${location.pathname === "/finance/dashboard"
                  ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                  : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                  }`}
                title={isCollapsed ? "Finance Dashboard" : ""}
              >
                <LayoutDashboard className="h-5 w-5 shrink-0" />
                {!isCollapsed && <span>Finance Dashboard</span>}
              </Link>
            </li>
          )}

          {/* AI Screening (AIRS) Menu */}
          {airsRBACAccess && (
            <li
              data-tour="nav-airs"
              ref={airsRef}
              className="relative"
              onMouseEnter={handleAirsMouseEnter}
              onMouseLeave={handleAirsMouseLeave}
            >
              <div
                className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium cursor-pointer transition-all duration-200 ${location.pathname.startsWith("/ai-screening")
                  ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                  : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                  }`}
                title={isCollapsed ? "AI Screening" : ""}
              >
                <ScanSearch className="h-5 w-5 shrink-0" />

                {!isCollapsed && (
                  <>
                    <span className="flex-1">AI Screening</span>
                    <ChevronRight
                      className={`h-4 w-4 transition-all duration-300 ${airsHovered ? "translate-x-1" : ""
                        }`}
                    />
                  </>
                )}
              </div>

              {airsHovered && (
                <ul
                  className={`fixed w-fit min-w-[220px] max-h-[calc(100vh-16px)] overflow-y-auto overscroll-contain whitespace-nowrap bg-white text-[#0a174e] rounded-lg shadow-2xl z-[9999] py-2 border ${isCollapsed ? "left-20" : "left-64"
                    }`}
                  style={flyoutStyle(submenuTop)}
                  onMouseEnter={handleAirsMouseEnter}
                  onMouseLeave={handleAirsMouseLeave}
                >
                  {filteredAirsSubmenu.map((item) => (
                    <li key={item.label} className="group relative">
                      <NavLink
                        to={item.to}
                        className={({ isActive }) =>
                          `flex items-center justify-between px-4 py-2 text-xs transition-colors ${isActive
                            ? "bg-blue-100 text-[#0a174e] font-semibold"
                            : "hover:bg-[#263383] hover:text-white"
                          }`
                        }
                      >
                        <span>{item.label}</span>
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )}

          {/* Employee Onboarding (Non-General, Non-DM) */}
          {isIntranet && (
            <li
              data-tour="nav-eo"
              ref={eoRef}
              className="relative"
              onMouseEnter={handleEoMouseEnter}
              onMouseLeave={handleEoMouseLeave}
            >
              <div
                className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium cursor-pointer transition-all duration-200 ${location.pathname.startsWith("/employee-onboarding")
                  ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                  : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                  }`}
                title={isCollapsed ? "Employee Onboarding" : ""}
              >
                <Handshake className="h-5 w-5 shrink-0" />

                {!isCollapsed && (
                  <>
                    <span className="flex-1">Employee Onboarding</span>
                    <ChevronRight
                      className={`h-4 w-4 transition-all duration-300 ${eoHovered ? "translate-x-1" : ""
                        }`}
                    />
                  </>
                )}
              </div>

              {/* SAME POPUP STYLE AS RESOURCE MANAGEMENT */}
              {eoHovered && (
                <ul
                  className={`fixed w-fit min-w-[220px] max-h-[calc(100vh-16px)] overflow-y-auto overscroll-contain whitespace-nowrap bg-white text-[#0a174e] rounded-lg shadow-2xl z-[9999] py-2 border ${isCollapsed ? "left-20" : "left-64"
                    }`}
                  style={flyoutStyle(submenuTop)}
                  onMouseEnter={() => {
                    parentHoverRef.current = true;
                    cancelClose();
                    // if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
                  }}
                  onMouseLeave={() => {
                    parentHoverRef.current = false;
                    scheduleClose();
                  }}
                >
                  {filteredEoSubmenu.map((item) => (
                    <li
                      key={item.label}
                      onMouseEnter={(e) => handleParentHover(item, e)}
                      onMouseDown={(e) => { if (!item.children) handleParentLeave(); }}
                      // onMouseLeave={handleParentLeave}
                      className="relative group"
                    >
                      <NavLink
                        to={item.to}
                        onClick={(e) => { if (item.children && !item.to) e.preventDefault(); }}
                        className={({ isActive }) =>
                          `flex items-center justify-between px-4 py-2 text-xs transition-colors ${isActive
                            ? "bg-blue-100 text-[#0a174e] font-semibold"
                            : "hover:bg-[#263383] hover:text-white"
                          }`
                        }
                      >
                        <span>{item.label}</span>
                        {item.children && (
                          <ChevronRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" />
                        )}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )}


          {/* User Management (Admin Only) */}
          {isIntranet && isAdmin && (
            <li
              data-tour="nav-um"
              ref={userManagementRef}
              className="relative"
              onMouseEnter={handleUserMouseEnter}
              onMouseLeave={handleUserMouseLeave}
            >
              <div
                className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium cursor-pointer transition-all duration-200 ${location.pathname.startsWith("/user-management")
                  ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                  : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                  }`}
                title={isCollapsed ? "User Management" : ""}
              >
                <Users className="h-5 w-5 shrink-0" />
                {!isCollapsed && (
                  <>
                    <span className="flex-1">User Management</span>
                    <ChevronRight
                      className={`h-4 w-4 transition-all duration-300 ${userHovered ? "translate-x-1" : ""
                        }`}
                    />
                  </>
                )}
              </div>

              {/* User Management Submenu */}
              {userHovered && (
                <ul
                  className={`fixed w-fit min-w-[220px] max-h-[calc(100vh-16px)] overflow-y-auto overscroll-contain whitespace-nowrap bg-white text-[#0a174e] rounded-lg shadow-2xl z-[9999] py-2 border ${isCollapsed ? "left-20" : "left-64"
                    }`}
                  style={flyoutStyle(submenuTop)}
                  onMouseEnter={handleUserMouseEnter}
                  onMouseLeave={handleUserMouseLeave}
                >
                  {userManagementSubmenu.map((item) => (
                    <li key={item.label} className="group relative">
                      <NavLink
                        to={item.to}
                        className={({ isActive }) =>
                          `flex items-center justify-between px-4 py-2 text-xs transition-colors ${isActive
                            ? "bg-blue-100 text-[#0a174e] font-semibold"
                            : "hover:bg-[#263383] hover:text-white"
                          }`
                        }
                      >
                        <span>{item.label}</span>
                        {item.children && (
                          <ChevronRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" />
                        )}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )}

          {/* Resource Management (With Pop Label/Submenu) */}
          {isIntranet && (isAdmin || isRM || isDM) && (
            <li
              data-tour="nav-rm"
              ref={rmRef}
              className="relative"
              onMouseEnter={isAdminOnly ? undefined : handleRmMouseEnter}
              onMouseLeave={isAdminOnly ? undefined : handleRmMouseLeave}
            >
              {/* Admin-only user → Direct Link to Client Management, no submenu */}
              {isAdminOnly ? (
                <Link
                  to="/resource-management"
                  onMouseEnter={closeAllSubmenus}
                  className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium transition-all duration-200 ${location.pathname.startsWith("/resource-management")
                    ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                    : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                    }`}
                  title={isCollapsed ? "Resource Management" : ""}
                >
                  <UserCog2 className="h-5 w-5 shrink-0" />
                  {!isCollapsed && <span>Resource Management</span>}
                </Link>
              ) : (
                <>
                  {/* Resource Manager / Delivery Manager → Show Hover Menu */}
                  <div
                    className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium cursor-pointer transition-all duration-200 ${location.pathname.startsWith("/resource-management")
                      ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                      : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                      }`}
                  >
                    <UserCog2 className="h-5 w-5 shrink-0" />

                    {!isCollapsed && (
                      <>
                        <span className="flex-1">Resource Management</span>
                        <ChevronRight
                          className={`h-4 w-4 transition-all duration-300 ${rmHovered ? "translate-x-1" : ""
                            }`}
                        />
                      </>
                    )}
                  </div>

                  {/* Show submenu only for Resource Manager or Delivery Manager */}
                  {rmHovered && (
                    <ul
                      className={`fixed w-fit min-w-[220px] max-h-[calc(100vh-16px)] overflow-y-auto overscroll-contain whitespace-nowrap bg-white text-[#0a174e] rounded-lg shadow-2xl z-[9999] py-2 border ${isCollapsed ? "left-20" : "left-64"
                        }`}
                      style={flyoutStyle(submenuTop)}
                      onMouseEnter={handleRmMouseEnter}
                      onMouseLeave={handleRmMouseLeave}
                    >
                      {resourceManagementItems.map((item) => (
                        <li key={item.label} className="group relative">
                          <NavLink
                            to={item.to}
                            end
                            className={({ isActive }) =>
                              `flex items-center justify-between px-4 py-2 text-xs transition-colors ${isActive
                                ? "bg-blue-100 text-[#0a174e] font-semibold"
                                : "hover:bg-[#263383] hover:text-white"
                              }`
                            }
                          >
                            <span>{item.label}</span>
                            {item.children && (
                              <ChevronRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" />
                            )}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </li>
          )}

          {/* 5. Remaining Items (Leave, Timesheets, Calendar) */}

          {isIntranet && filteredNavigation.slice(1).map((item) => {
            const isActive = location.pathname === item.href;
            return (
              <li key={item.name} data-tour={item.tourId}>
                <Link
                  to={item.href}
                  onMouseEnter={closeAllSubmenus}
                  className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium transition-all duration-200 ${isActive
                    ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                    : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                    }`}
                  title={isCollapsed ? item.name : ""}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  {!isCollapsed && <span>{item.name}</span>}
                </Link>
              </li>
            );
          })}

          {/* Timesheets flyout: My time + Team pages (TS_SUBMENU). Clicking the row opens My timesheets. */}
          {isIntranet && (
            <li
              data-tour="nav-timesheets"
              ref={tsRef}
              className="relative"
              onMouseEnter={handleTsMouseEnter}
              onMouseLeave={handleTsMouseLeave}
            >
              <Link
                to="/timesheets"
                onFocus={handleTsMouseEnter}
                aria-haspopup="menu"
                aria-expanded={tsHovered}
                className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium transition-all duration-200 ${isTimesheetPath
                  ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                  : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                  }`}
                title={isCollapsed ? "Timesheets" : ""}
              >
                <Clock className="h-5 w-5 shrink-0" />
                {!isCollapsed && (
                  <>
                    <span className="flex-1">Timesheets</span>
                    <ChevronRight
                      className={`h-4 w-4 transition-all duration-300 ${tsHovered ? "translate-x-1" : ""}`}
                    />
                  </>
                )}
              </Link>

              {tsHovered && (
                <ul
                  role="menu"
                  aria-label="Timesheets"
                  className={`fixed w-fit min-w-[220px] whitespace-nowrap bg-white text-[#0a174e] rounded-lg shadow-2xl z-[9999] py-2 border ${isCollapsed ? "left-20" : "left-64"
                    }`}
                  style={flyoutStyle(submenuTop)}
                  onMouseEnter={() => {
                    parentHoverRef.current = true;
                    cancelClose();
                  }}
                  onMouseLeave={handleTsMouseLeave}
                >
                  {filteredTsSubmenu.map((item) => (
                    <li key={item.to} role="none">
                      <NavLink
                        role="menuitem"
                        to={item.to}
                        end={Boolean(item.end)}
                        onClick={() => setTsHovered(false)}
                        className={({ isActive }) =>
                          `flex items-center justify-between px-4 py-2 text-xs transition-colors ${isActive
                            ? "bg-blue-100 text-[#0a174e] font-semibold"
                            : "hover:bg-[#263383] hover:text-white"
                          }`
                        }
                      >
                        <span>{item.label}</span>
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )}

          {isFinance && (
            <>
              {/* Expense Management (XMS) */}
              <li
                data-tour="nav-xms"
                ref={xmsRef}
                className="relative"
                onMouseEnter={handleXmsMouseEnter}
                onMouseLeave={handleXmsMouseLeave}
              >
                <div
                  className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium cursor-pointer transition-all duration-200 ${location.pathname.startsWith("/expense-management")
                    ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                    : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                    }`}
                  title={isCollapsed ? "Expense Management" : ""}
                >
                  <span className="relative shrink-0">
                    <Receipt className="h-5 w-5" />
                    {isCollapsed && xmsAlertCount > 0 && (
                      <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[#0a174e]" aria-label="Needs your attention" />
                    )}
                  </span>

                  {!isCollapsed && (
                    <>
                      <span className="flex-1">Expense Management</span>
                      {xmsAlertCount > 0 && (
                        <span
                          className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white"
                          title="Needs your attention"
                          data-xms-alert-badge
                        >
                          !
                        </span>
                      )}
                      <ChevronRight
                        className={`h-4 w-4 transition-all duration-300 ${xmsHovered ? "translate-x-1" : ""
                          }`}
                      />
                    </>
                  )}
                </div>

                {xmsHovered && (
                  <ul
                    className={`fixed w-fit min-w-[220px] max-h-[calc(100vh-16px)] overflow-y-auto overscroll-contain whitespace-nowrap bg-white text-[#0a174e] rounded-lg shadow-2xl z-[9999] py-2 border ${isCollapsed ? "left-20" : "left-64"
                      }`}
                    style={flyoutStyle(submenuTop)}
                    onMouseEnter={() => {
                      parentHoverRef.current = true;
                      cancelClose();
                    }}
                    onMouseLeave={() => {
                      parentHoverRef.current = false;
                      scheduleClose();
                    }}
                  >
                    {filteredXmsSubmenu.map((item) => (
                      <li
                        key={item.label}
                        onMouseEnter={(e) => handleParentHover(item, e, "xms")}
                        onMouseDown={(e) => { if (!item.children) handleParentLeave(); }}
                        className="relative group"
                      >
                        <NavLink
                          // With a warning (e.g. an overdue advance), the item opens the record that needs attention.
                          to={xmsAlerts[item.to]?.to || item.to}
                          title={xmsAlerts[item.to] ? `${xmsAlerts[item.to].label}: click to open it` : undefined}
                          end={Boolean(item.end)}
                          onClick={(e) => { if (item.children) e.preventDefault(); }}
                          className={({ isActive }) =>
                            `flex items-center justify-between px-4 py-2 text-xs transition-colors ${isActive
                              ? "bg-blue-100 text-[#0a174e] font-semibold"
                              : "hover:bg-[#263383] hover:text-white"
                            }`
                          }
                        >
                          <span className="flex items-center gap-1.5">
                            {item.label}
                            {xmsAlerts[item.to] && (
                              <AlertCircle className="h-3.5 w-3.5 text-rose-500" aria-label={xmsAlerts[item.to].label} data-xms-alert />
                            )}
                          </span>
                          {item.children && (
                            <ChevronRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" />
                          )}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                )}
              </li>

              {/* Accounts Payable (Admin, Vendor Intake, AP Executive, Finance Executive only) */}
              {isApUser && (
                <li
                  data-tour="nav-ap"
                  ref={apRef}
                  className="relative"
                  onMouseEnter={handleApMouseEnter}
                  onMouseLeave={handleApMouseLeave}
                >
                  <div
                    className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium cursor-pointer transition-all duration-200 ${location.pathname.startsWith("/accounts-payable")
                      ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                      : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                      }`}
                    title={isCollapsed ? "Accounts Payable" : ""}
                  >
                    <ApModuleIcon className="h-5 w-5 shrink-0" />

                    {!isCollapsed && (
                      <>
                        <span className="flex-1">Accounts Payable</span>
                        <ChevronRight
                          className={`h-4 w-4 transition-all duration-300 ${apHovered ? "translate-x-1" : ""
                            }`}
                        />
                      </>
                    )}
                  </div>

                  {apHovered && (
                    <ul
                      className={`fixed w-fit min-w-[220px] max-h-[calc(100vh-16px)] overflow-y-auto overscroll-contain whitespace-nowrap bg-white text-[#0a174e] rounded-lg shadow-2xl z-[9999] py-2 border ${isCollapsed ? "left-20" : "left-64"
                        }`}
                      style={flyoutStyle(submenuTop)}
                      onMouseEnter={() => {
                        parentHoverRef.current = true;
                        cancelClose();
                      }}
                      onMouseLeave={handleApMouseLeave}
                    >
                      {filteredApSubmenu.map((item) => (
                        <li
                          key={item.label}
                          className="group relative"
                          onMouseEnter={(e) => handleParentHover(item, e, "ap")}
                          onMouseDown={() => handleParentLeave()}
                        >
                          <NavLink
                            to={item.to}
                            className={({ isActive }) =>
                              `flex items-center justify-between px-4 py-2 text-xs transition-colors ${isActive || isApItemActive(item)
                                ? "bg-blue-100 text-[#0a174e] font-semibold"
                                : "hover:bg-[#263383] hover:text-white"
                              }`
                            }
                          >
                            <span>{item.label}</span>
                            {item.children && (
                              <ChevronRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" />
                            )}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )}

              {/* Accounts Receivable — Super Admin (full), Finance Executive
                  (Maker items only), Finance Manager (Billing Approvals only) */}
              {canSeeAr && (
                <li
                  data-tour="nav-ar"
                  ref={arRef}
                  className="relative"
                  onMouseEnter={handleArMouseEnter}
                  onMouseLeave={handleArMouseLeave}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    data-ar-trigger
                    onClick={() => navigate(arLandingPath)}
                    // A div is not a button, so the keyboard has to be wired by hand. Enter / Space /
                    // ArrowRight open the flyout and move focus into it — the only way a keyboard user
                    // reaches the categories a mouse user gets on hover; every page below, the landing
                    // page included, is reachable from there. Escape closes it again.
                    onKeyDown={handleArTriggerKeyDown}
                    className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium cursor-pointer transition-all duration-200 ${location.pathname.startsWith("/account-receivable")
                      ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
                      : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
                      }`}
                    title={isCollapsed ? "Account Receivable" : ""}
                  >
                    <ArModuleIcon className="h-5 w-5 shrink-0" />

                    {!isCollapsed && (
                      <>
                        <span className="flex-1">Account Receivable</span>
                        <ChevronRight
                          className={`h-4 w-4 transition-all duration-300 ${arHovered ? "translate-x-1" : ""
                            }`}
                        />
                      </>
                    )}
                  </div>

                  {arHovered && (
                    // First level: functional categories (Dashboard / Configuration link straight to their page).
                    <ul
                      ref={arFlyoutRef}
                      role="menu"
                      aria-label="Account Receivable"
                      className={`fixed w-fit min-w-[220px] max-h-[calc(100vh-16px)] overflow-y-auto overscroll-contain whitespace-nowrap bg-white text-[#0a174e] rounded-lg shadow-2xl z-[9999] py-2 border ${isCollapsed ? "left-20" : "left-64"
                        }`}
                      style={flyoutStyle(submenuTop)}
                      onMouseEnter={() => {
                        parentHoverRef.current = true;
                        cancelClose();
                      }}
                      onMouseLeave={() => {
                        parentHoverRef.current = false;
                        scheduleClose();
                      }}
                    >
                      {arSubmenu.map((item) => {
                        const active = activeArCategory?.label === item.label;
                        const expanded = isArCategoryExpanded(item);
                        const rowClass = `flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs transition-colors focus:outline-none focus-visible:bg-[#263383] focus-visible:text-white ${active || expanded
                          ? "bg-blue-100 text-[#0a174e] font-semibold"
                          : "hover:bg-[#263383] hover:text-white"
                          }`;
                        return (
                          <li
                            key={item.label}
                            role="none"
                            className="group relative"
                            onMouseEnter={(e) => handleParentHover(item, e, "ar")}
                            onMouseDown={() => {
                              if (!item.children) handleParentLeave();
                            }}
                          >
                            {item.children ? (
                              <button
                                type="button"
                                role="menuitem"
                                data-ar-row
                                aria-haspopup="menu"
                                aria-expanded={expanded}
                                ref={(el) => {
                                  arRowRefs.current[item.label] = el;
                                }}
                                onClick={(e) => toggleArCategory(item, e.currentTarget)}
                                onKeyDown={(e) => handleArCategoryKeyDown(item, e)}
                                className={rowClass}
                              >
                                <span className="flex-1">{item.label}</span>
                                <ChevronRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
                              </button>
                            ) : (
                              <Link
                                to={item.to}
                                role="menuitem"
                                data-ar-row
                                aria-current={active ? "page" : undefined}
                                ref={(el) => {
                                  arRowRefs.current[item.label] = el;
                                }}
                                onKeyDown={(e) => handleArCategoryKeyDown(item, e)}
                                className={rowClass}
                              >
                                <span className="flex-1">{item.label}</span>
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              )}
            </>
          )}

        </ul>

        {childMenu && childMenuOpen && (
          <ul
            ref={childMenuRef}
            role={childMenuOwner === "ar" ? "menu" : undefined}
            aria-label={childMenuOwner === "ar" ? childMenuLabel : undefined}
            onKeyDown={handleArChildKeyDown}
            className={`fixed w-fit min-w-[220px] max-h-[calc(100vh-16px)] overflow-y-auto overscroll-contain whitespace-nowrap bg-white text-[#0a174e] rounded-lg shadow-2xl z-[9999] py-2 border ${childLeft != null ? "" : isCollapsed ? "left-[305px]" : "left-[480px]"
              }`}
            style={{ ...flyoutStyle(childTop - 4), ...(childLeft != null ? { left: `${childLeft}px` } : {}) }}
            onMouseEnter={() => {
              childHoverRef.current = true;
              cancelClose();
            }}
            onMouseLeave={() => {
              childHoverRef.current = false;
              scheduleClose();
            }}
            onMouseDown={() => {
              childHoverRef.current = false;
              scheduleClose();
            }}
          >
            {childMenu.map((child) => {
              // AR pages also count as active on their detail / edit sub-routes (item.match).
              const arActive = childMenuOwner === "ar" && isArMenuItemActive(child, location.pathname);
              return (
              <li key={child.label} className="group relative" role={childMenuOwner === "ar" ? "none" : undefined}>
                <NavLink
                  to={child.to}
                  end={Boolean(child.end)}
                  role={childMenuOwner === "ar" ? "menuitem" : undefined}
                  aria-current={arActive ? "page" : undefined}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-4 py-2 text-xs transition-colors focus:outline-none focus-visible:bg-[#263383] focus-visible:text-white ${(childMenuOwner === "ar" ? arActive : isActive)
                      ? "bg-blue-100 text-[#0a174e] font-semibold"
                      : "hover:bg-[#263383] hover:text-white"
                    }`
                  }
                >
                  <span>{child.label}</span>
                  {child.children && (
                    <ChevronRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" />
                  )}
                </NavLink>
              </li>
              );
            })}
          </ul>
        )}
      </nav>
    </aside>
  );
};

export default Sidebar;

// : (isPM && !isRM && !isDM) ? (
//                 <Link
//                   to="/resource-management/projects"
//                   className={`flex items-center gap-3 px-4 py-3 rounded-md text-xs font-medium transition-all duration-200 ${location.pathname.startsWith("/resource-management/projects")
//                     ? "bg-[#263383] text-white border-l-4 border-[#ff3d72]"
//                     : "text-gray-300 hover:bg-[#0f1536] hover:text-white"
//                     }`}
//                   title={isCollapsed ? "Resource Project Management" : ""}
//                 >
//                   <UserCog2 className="h-5 w-5 shrink-0" />
//                   {!isCollapsed && <span>Resource Project Management</span>}
//                 </Link>
//               )
