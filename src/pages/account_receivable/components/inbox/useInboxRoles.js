import { useAuth } from "../../../../contexts/AuthContext";
import { ROLES } from "../../../../config/sidebarConfig";

/**
 * UI-visibility flags for the incoming email screens, mirroring the backend:
 * @AnyFinanceRole (Finance Executive or Finance Manager) for everything,
 * @ManagerOnly for resolution approval. The backend stays authoritative —
 * these flags only hide controls the user could not use anyway.
 */
export default function useInboxRoles() {
  const { user, hasRole } = useAuth();
  const isExecutive = Boolean(hasRole?.([ROLES.FINANCE_EXECUTIVE]));
  const isManager = Boolean(hasRole?.([ROLES.FINANCE_MANAGER]));
  // The backend records an actor as their email (or name when no email) — see FinancialActionAuthorizer.
  const actorLabels = [user?.email, user?.name].filter(Boolean).map((v) => String(v).toLowerCase());
  const userId = user?.user_id != null && user.user_id !== "" ? Number(user.user_id) : null;
  return {
    isFinance: isExecutive || isManager,
    isExecutive,
    isManager,
    userId: Number.isFinite(userId) ? userId : null,
    displayName: user?.name || user?.email || null,
    isCurrentActor: (recordedBy) => Boolean(recordedBy) && actorLabels.includes(String(recordedBy).toLowerCase()),
  };
}
