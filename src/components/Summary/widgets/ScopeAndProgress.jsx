// src/components/Summary/widgets/ScopeAndProgress.jsx
import React, { useMemo } from "react";
import { Card, Typography, Tooltip } from "antd";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import {
  FiCheckSquare,
  FiBookmark,
  FiZap,
  FiAlertTriangle,
  FiClock,
  FiUserX,
  FiTrendingUp,
} from "react-icons/fi";
import { motion } from "framer-motion";
import { itemVariants } from "../../../pages/Projects/Summary/uiConfig";

const { Title, Text } = Typography;

const DAY_MS = 24 * 60 * 60 * 1000;

const PHASE_COLORS = {
  done: "#4f46e5",
  inProgress: "#f59e0b",
  todo: "#e5e7eb",
};

const getWorkStatusId = (item) =>
  item.status?.id ?? item.statusId ?? item.status?.statusId ?? null;

const getWorkStatusName = (item) =>
  item.status?.name ??
  item.statusName ??
  (typeof item.status === "string" ? item.status : null) ??
  item.status?.label ??
  "";

const normalize = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");

const getDueDate = (item) => {
  const raw = item.dueDate ?? item.endDate ?? item.deadline;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
};

const isUnassigned = (item) =>
  (item.assigneeId ?? item.assignee?.id) == null && !item.assigneeName;

const StatTile = ({ icon, name, total, done, accent }) => {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="rounded-lg border border-gray-100 bg-gray-50 p-4 transition-all duration-200 hover:bg-white hover:shadow-sm hover:-translate-y-0.5">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase tracking-wide font-semibold text-slate-500">
          {name}
        </span>
        <span className={`flex items-center justify-center w-8 h-8 rounded-md ${accent}`}>
          {icon}
        </span>
      </div>
      <div className="mt-2 text-2xl font-bold text-slate-800">{total}</div>
      {done != null ? (
        <>
          <div className="mt-2 h-1.5 w-full rounded-full bg-gray-200 overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-indigo-500"
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.5, ease: "easeOut" }}
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {done} of {total} done · {pct}%
          </div>
        </>
      ) : (
        <div className="mt-2 text-[11px] text-slate-500">Feature groups in this project</div>
      )}
    </div>
  );
};

const AttentionTile = ({ icon, label, value, hint, tone }) => {
  const active = value > 0;
  return (
    <Tooltip title={hint}>
      <div
        className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 ${
          active ? tone : "border-gray-100 bg-white text-slate-400"
        }`}
      >
        <span className="text-lg shrink-0">{icon}</span>
        <div className="min-w-0">
          <div className={`text-lg font-bold leading-none ${active ? "" : "text-slate-500"}`}>
            {value}
          </div>
          <div className="text-[11px] mt-1 truncate">{label}</div>
        </div>
      </div>
    </Tooltip>
  );
};

const ScopeAndProgress = ({ epics = [], stories = [], tasks = [], statuses = [] }) => {
  // Treat the lowest-sortOrder status as "To do" and the highest as "Done";
  // anything in between counts as in progress.
  const { doneStatus, todoStatus } = useMemo(() => {
    if (!statuses || statuses.length === 0) return {};
    const sorted = [...statuses].sort((a, b) => a.sortOrder - b.sortOrder);
    return { todoStatus: sorted[0], doneStatus: sorted[sorted.length - 1] };
  }, [statuses]);

  const phaseOf = useMemo(() => {
    const matches = (item, status, fallbackName) => {
      const id = getWorkStatusId(item);
      if (status?.id != null && id != null) return String(id) === String(status.id);
      const name = normalize(getWorkStatusName(item));
      if (status?.name) return name === normalize(status.name);
      return name === fallbackName;
    };
    return (item) => {
      if (matches(item, doneStatus, "done")) return "done";
      if (matches(item, todoStatus, "todo")) return "todo";
      return "inProgress";
    };
  }, [doneStatus, todoStatus]);

  const stats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekAhead = new Date(today.getTime() + 7 * DAY_MS);

    const phase = { done: 0, inProgress: 0, todo: 0 };
    let storiesDone = 0;
    let tasksDone = 0;
    let overdue = 0;
    let dueSoon = 0;
    let unassigned = 0;
    let highOpen = 0;

    const visit = (item, type) => {
      const p = phaseOf(item);
      phase[p]++;
      if (p === "done") {
        if (type === "story") storiesDone++;
        else tasksDone++;
        return;
      }
      const due = getDueDate(item);
      if (due) {
        if (due < today) overdue++;
        else if (due <= weekAhead) dueSoon++;
      }
      if (isUnassigned(item)) unassigned++;
      const pr = String(item.priority || "").toUpperCase();
      if (pr === "HIGH" || pr === "CRITICAL") highOpen++;
    };

    stories.forEach((s) => visit(s, "story"));
    tasks.forEach((t) => visit(t, "task"));

    return { phase, storiesDone, tasksDone, overdue, dueSoon, unassigned, highOpen };
  }, [stories, tasks, phaseOf]);

  const totalItems = stories.length + tasks.length;
  const { phase } = stats;
  const progressPercentage =
    totalItems > 0 ? Math.round((phase.done / totalItems) * 100) : 0;

  const ringData = useMemo(() => {
    const data = [
      { key: "done", name: "Done", value: phase.done },
      { key: "inProgress", name: "In progress", value: phase.inProgress },
      { key: "todo", name: "To do", value: phase.todo },
    ];
    // Recharts draws nothing for an all-zero series; show an empty track instead.
    return totalItems > 0 ? data : [{ key: "todo", name: "Empty", value: 1 }];
  }, [phase, totalItems]);

  const legend = [
    { key: "done", label: "Done", value: phase.done },
    { key: "inProgress", label: "In progress", value: phase.inProgress },
    { key: "todo", label: "To do", value: phase.todo },
  ];

  return (
    <motion.div variants={itemVariants} initial="hidden" animate="visible">
      <Card
        title={
          <div className="flex items-center justify-between">
            <Title level={4} className="!mb-0 font-bold">
              Scope & Progress
            </Title>
            <span className="text-xs font-normal text-slate-500">
              {totalItems} work item{totalItems === 1 ? "" : "s"}
            </span>
          </div>
        }
        className="shadow-md hover:shadow-lg transition-all duration-200 border border-gray-200"
        styles={{
          header: { marginBottom: 0, borderBottom: "none", paddingBottom: 0 },
          body: { padding: "8px 24px 24px 24px" },
        }}
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* Left: scope + attention */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <StatTile
                name="Epics"
                total={epics.length}
                done={null}
                accent="bg-purple-50 text-purple-600"
                icon={<FiZap />}
              />
              <StatTile
                name="User Stories"
                total={stories.length}
                done={stats.storiesDone}
                accent="bg-green-50 text-green-600"
                icon={<FiBookmark />}
              />
              <StatTile
                name="Tasks"
                total={tasks.length}
                done={stats.tasksDone}
                accent="bg-blue-50 text-blue-600"
                icon={<FiCheckSquare />}
              />
            </div>

            <div>
              <div className="text-xs uppercase tracking-wide font-semibold text-slate-500 mb-2">
                Needs attention
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <AttentionTile
                  icon={<FiAlertTriangle />}
                  label="Overdue"
                  value={stats.overdue}
                  hint="Open stories/tasks whose due date has passed"
                  tone="border-rose-200 bg-rose-50 text-rose-700"
                />
                <AttentionTile
                  icon={<FiClock />}
                  label="Due in 7 days"
                  value={stats.dueSoon}
                  hint="Open stories/tasks due within the next week"
                  tone="border-amber-200 bg-amber-50 text-amber-700"
                />
                <AttentionTile
                  icon={<FiUserX />}
                  label="Unassigned"
                  value={stats.unassigned}
                  hint="Open stories/tasks with no assignee"
                  tone="border-sky-200 bg-sky-50 text-sky-700"
                />
                <AttentionTile
                  icon={<FiTrendingUp />}
                  label="High / Critical open"
                  value={stats.highOpen}
                  hint="Open stories/tasks marked High or Critical priority"
                  tone="border-orange-200 bg-orange-50 text-orange-700"
                />
              </div>
            </div>
          </div>

          {/* Right: overall progress */}
          <div className="flex flex-col items-center justify-center rounded-lg border border-gray-100 bg-gray-50 p-4">
            <Text strong className="mb-1 text-xs uppercase tracking-wide font-bold">
              Overall Progress
            </Text>
            <div className="w-40 h-40 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={ringData}
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={70}
                    startAngle={90}
                    endAngle={-270}
                    dataKey="value"
                    stroke="none"
                    isAnimationActive
                  >
                    {ringData.map((d) => (
                      <Cell key={d.key} fill={PHASE_COLORS[d.key]} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <Title level={3} className="!mb-0 !text-indigo-600 font-bold">
                  {progressPercentage}%
                </Title>
                <Text type="secondary" className="text-xs font-semibold">
                  {phase.done} / {totalItems} done
                </Text>
              </div>
            </div>
            <div className="mt-3 w-full max-w-[220px] space-y-1.5">
              {legend.map((l) => (
                <div key={l.key} className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 text-slate-600">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: PHASE_COLORS[l.key], border: l.key === "todo" ? "1px solid #d1d5db" : "none" }}
                    />
                    {l.label}
                  </span>
                  <span className="font-semibold text-slate-800">
                    {l.value}
                    <span className="ml-1 font-normal text-slate-400">
                      ({totalItems ? Math.round((l.value / totalItems) * 100) : 0}%)
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
};

export default React.memo(ScopeAndProgress);
