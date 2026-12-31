// src/pages/Projects/MyWork/hooks/useMyWork.js
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchMyWork,
  fetchMyWorkCompleted,
  fetchProjectStatuses,
  updateTaskStatus,
  updateStoryStatus,
  updateBugStatus,
} from "../api/myWorkApi";
import { isDoneStatus } from "../utils/myWorkUtils";

// Manager items arrive under a backend-dependent key — find whichever is present.
const MANAGER_KEYS = ["project_MANAGERItems", "PROJECT_MANAGERItems", "projectManagerItems", "managerItems"];
const managerKeyOf = (data) => MANAGER_KEYS.find((k) => Array.isArray(data?.[k]));

// Apply `fn(items) => items` to both the member groups and the manager list.
const updateAllItems = (old, fn) => {
  if (!old) return old;
  const next = {
    ...old,
    projects: (old.projects || [])
      .map((group) => ({ ...group, items: fn(group.items || []) })),
  };
  const mk = managerKeyOf(old);
  if (mk) next[mk] = fn(old[mk]);
  return next;
};

// ── Query keys ────────────────────────────────────────────────────────────────
export const MY_WORK_KEY      = (userId) => ["myWork", userId];
export const MY_WORK_COMPLETED_KEY = (userId) => ["myWorkCompleted", userId];
export const PROJECT_STATUSES_KEY  = (projectId) => ["projectStatuses", projectId];

// ─────────────────────────────────────────────────────────────────────────────
// Main data hook
// ─────────────────────────────────────────────────────────────────────────────
export const useMyWorkData = (userId) =>
  useQuery({
    queryKey:  MY_WORK_KEY(userId),
    queryFn:   () => fetchMyWork(userId),
    enabled:   !!userId,
    staleTime: 60_000,          // 60 s — show cached data instantly, refresh silently
    gcTime:    5 * 60_000,      // keep in cache 5 min
    retry:     2,
  });

// ─────────────────────────────────────────────────────────────────────────────
// Completed items (lazy — only fetches when enabled)
// ─────────────────────────────────────────────────────────────────────────────
export const useMyWorkCompleted = (userId, enabled) =>
  useQuery({
    queryKey:  MY_WORK_COMPLETED_KEY(userId),
    queryFn:   () => fetchMyWorkCompleted(userId),
    enabled:   !!userId && enabled,
    staleTime: 2 * 60_000,
  });

// ─────────────────────────────────────────────────────────────────────────────
// Project statuses (for status change dropdown)
// Cached 5 min — statuses change rarely
// ─────────────────────────────────────────────────────────────────────────────
export const useProjectStatuses = (projectId) =>
  useQuery({
    queryKey:  PROJECT_STATUSES_KEY(projectId),
    queryFn:   () => fetchProjectStatuses(projectId),
    enabled:   !!projectId,
    staleTime: 5 * 60_000,
    gcTime:    10 * 60_000,
  });

// ─────────────────────────────────────────────────────────────────────────────
// Status update mutation — optimistic UI
// ─────────────────────────────────────────────────────────────────────────────
export const useUpdateStatus = (userId) => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ type, id, statusId, status }) => {
      if (type === "TASK")  return updateTaskStatus({ taskId: id, statusId });
      if (type === "STORY") return updateStoryStatus({ storyId: id, statusId });
      if (type === "BUG")   return updateBugStatus({ bugId: id, status });
    },

    // Optimistic: update the cached data immediately before server responds
    onMutate: async ({ type, id, statusId, status, statusName }) => {
      await qc.cancelQueries({ queryKey: MY_WORK_KEY(userId) });
      const prev = qc.getQueryData(MY_WORK_KEY(userId));

      qc.setQueryData(MY_WORK_KEY(userId), (old) =>
        updateAllItems(old, (items) => items.map((item) =>
              item.id === id && item.type === type
                ? {
                    ...item,
                    statusId:   statusId ?? item.statusId,
                    statusName: statusName ?? item.statusName,
                    bugStatus:  type === "BUG" ? (status ?? item.bugStatus) : item.bugStatus,
                  }
                : item
        ))
      );

      return { prev };
    },

    // Rollback on error
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(MY_WORK_KEY(userId), ctx.prev);
    },

    // Always refetch after mutation settles
    onSettled: () => {
      qc.invalidateQueries({ queryKey: MY_WORK_KEY(userId) });
    },
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// Mark Done mutation — optimistic removal from active list
// ─────────────────────────────────────────────────────────────────────────────
export const useMarkDone = (userId) => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ type, id, projectId, doneStatusId, doneStatus }) => {
      if (type === "TASK" || type === "STORY") {
        let statusId = doneStatusId;
        if (!statusId) {
          // Resolve the project's "done"-like status (Done / Closed / Completed…)
          const statuses = await qc.fetchQuery({
            queryKey:  PROJECT_STATUSES_KEY(projectId),
            queryFn:   () => fetchProjectStatuses(projectId),
            staleTime: 5 * 60_000,
          });
          const done = (statuses || [])
            .slice()
            .sort((a, b) => (b.sortOrder ?? 0) - (a.sortOrder ?? 0))
            .find((st) => isDoneStatus(st.name));
          if (!done) throw new Error("This project has no Done/Closed status configured.");
          statusId = done.id;
        }
        return type === "TASK"
          ? updateTaskStatus({ taskId: id, statusId })
          : updateStoryStatus({ storyId: id, statusId });
      }
      if (type === "BUG")   return updateBugStatus({ bugId: id, status: doneStatus || "CLOSED" });
    },

    onMutate: async ({ type, id }) => {
      await qc.cancelQueries({ queryKey: MY_WORK_KEY(userId) });
      const prev = qc.getQueryData(MY_WORK_KEY(userId));

      // Optimistically remove from projects list — card animates out
      qc.setQueryData(MY_WORK_KEY(userId), (old) => {
        if (!old) return old;
        const isTarget = (item) => item.id === id && item.type === type;
        const wasMine = (old.projects || []).some((g) => (g.items || []).some(isTarget));
        const next = updateAllItems(old, (items) => items.filter((item) => !isTarget(item)));
        next.projects = next.projects.filter((group) => group.items.length > 0);
        if (wasMine) next.allActiveCount = Math.max(0, (old.allActiveCount || 0) - 1);
        return next;
      });

      return { prev };
    },

    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(MY_WORK_KEY(userId), ctx.prev);
    },

    onSettled: () => {
      qc.invalidateQueries({ queryKey: MY_WORK_KEY(userId) });
      qc.invalidateQueries({ queryKey: MY_WORK_COMPLETED_KEY(userId) });
    },
  });
};