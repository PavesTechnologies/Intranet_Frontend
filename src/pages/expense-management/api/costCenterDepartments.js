import { useEffect, useState } from "react";
import api from "@/api/axiosInstance";
import { lookupService } from "@/pages/expense-management/api/expenseReportsApi";

// Cost center → department name. Cost centers store only the department id; the
// name comes from the Employee Onboarding departments master (as on the Cost
// Center page). Loaded once and shared; if either call fails the department is
// simply not shown.
let costCenterDepartmentsPromise = null;
export function loadCostCenterDepartments() {
  if (!costCenterDepartmentsPromise) {
    const onboardingUrl = window.__APP_CONFIG__?.EMPLOYEE_ONBOARDING_URL || "";
    const departments = api
      .get(`${onboardingUrl}/masters/departments/`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then((res) => (Array.isArray(res.data) ? res.data : res.data?.data || []))
      .catch(() => []);
    costCenterDepartmentsPromise = Promise.all([lookupService.getActiveCostCenters().catch(() => []), departments]).then(
      ([costCenters, depts]) => {
        const deptName = Object.fromEntries(depts.map((d) => [d.department_uuid, d.department_name]));
        const map = {};
        costCenters.forEach((c) => {
          const name = c.departmentName || deptName[c.departmentUuid];
          if (name) map[c.costCenterId] = name;
        });
        if (!depts.length) costCenterDepartmentsPromise = null; // retry next time
        return map;
      }
    );
  }
  return costCenterDepartmentsPromise;
}

export function useCostCenterDepartments() {
  const [map, setMap] = useState({});
  useEffect(() => {
    let alive = true;
    loadCostCenterDepartments().then((m) => alive && setMap(m));
    return () => {
      alive = false;
    };
  }, []);
  return map;
}


/** "Eng · Engineering", plus "(Department)" only when the department name adds something. */
export function costCenterLabel(cc, department) {
  const base = [cc.costCenterCode, cc.costCenterName].filter(Boolean).join(" · ");
  const same = department && cc.costCenterName && department.trim().toLowerCase() === cc.costCenterName.trim().toLowerCase();
  return department && !same ? `${base} (${department})` : base;
}
