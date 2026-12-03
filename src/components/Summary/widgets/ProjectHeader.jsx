// src/components/Summary/widgets/ProjectHeader.jsx
import React, { useMemo } from "react";
import { motion } from "framer-motion";
import { FiCalendar, FiCheck, FiClock, FiFlag } from "react-icons/fi";
import { itemVariants } from "../../../pages/Projects/Summary/uiConfig";

// Same lifecycle order used when creating/editing a project.
const STAGES = [
  "INITIATION",
  "PLANNING",
  "DESIGN",
  "DEVELOPMENT",
  "TESTING",
  "DEPLOYMENT",
  "MAINTENANCE",
  "COMPLETED",
];

const DAY_MS = 24 * 60 * 60 * 1000;

const toLabel = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

const parseDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const formatDate = (d) =>
  d
    ? d.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })
    : "—";

const LEVEL_STYLES = {
  LOW: "bg-emerald-50 text-emerald-700 border-emerald-200",
  MEDIUM: "bg-amber-50 text-amber-700 border-amber-200",
  HIGH: "bg-orange-50 text-orange-700 border-orange-200",
  CRITICAL: "bg-rose-50 text-rose-700 border-rose-200",
};

const STATUS_STYLES = {
  ACTIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
  PLANNING: "bg-sky-50 text-sky-700 border-sky-200",
  COMPLETED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  ARCHIVED: "bg-gray-100 text-gray-600 border-gray-200",
};

const Badge = ({ label, value, styles }) => {
  if (!value) return null;
  const key = String(value).toUpperCase();
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded-full border ${
        styles[key] || "bg-gray-50 text-gray-700 border-gray-200"
      }`}
    >
      {label && <span className="opacity-70">{label}:</span>}
      {toLabel(value)}
    </span>
  );
};

const ProjectHeader = ({ projectName, project, stage }) => {
  const currentStage = String(stage || "INITIATION").toUpperCase();
  const stageIndex = STAGES.indexOf(currentStage);

  const timeline = useMemo(() => {
    const start = parseDate(project?.startDate);
    const end = parseDate(project?.endDate);
    if (!start || !end || end <= start) return { start, end, valid: false };

    const today = new Date();
    const totalDays = Math.max(1, Math.round((end - start) / DAY_MS));
    const elapsed = Math.min(totalDays, Math.max(0, Math.round((today - start) / DAY_MS)));
    const remaining = Math.round((end - today) / DAY_MS);
    return {
      start,
      end,
      valid: true,
      percent: Math.round((elapsed / totalDays) * 100),
      remaining,
      notStarted: today < start,
    };
  }, [project?.startDate, project?.endDate]);

  const remainingLabel = !timeline.valid
    ? null
    : timeline.notStarted
      ? `Starts in ${Math.ceil((timeline.start - new Date()) / DAY_MS)} days`
      : timeline.remaining < 0
        ? `${Math.abs(timeline.remaining)} days past end date`
        : `${timeline.remaining} days remaining`;

  const name = project?.name || projectName || "Project";

  return (
    <motion.div
      variants={itemVariants}
      initial="hidden"
      animate="visible"
      className="bg-white border border-gray-200 rounded-lg shadow-md p-5"
    >
      {/* Title row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold text-slate-800 truncate">{name}</h2>
            {project?.projectKey && (
              <span className="px-2 py-0.5 text-xs font-mono rounded bg-slate-100 text-slate-600">
                {project.projectKey}
              </span>
            )}
          </div>
          {project?.description && (
            <p className="text-sm text-slate-500 mt-1 line-clamp-2 max-w-3xl">
              {project.description}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge value={project?.status} styles={STATUS_STYLES} />
          <Badge label="Priority" value={project?.priorityLevel} styles={LEVEL_STYLES} />
          <Badge label="Risk" value={project?.riskLevel} styles={LEVEL_STYLES} />
        </div>
      </div>

      {/* Stage stepper */}
      <div className="mt-5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Project stage
          </span>
          <span className="text-xs font-medium text-indigo-700">
            {toLabel(currentStage)}
            {stageIndex >= 0 && ` · step ${stageIndex + 1} of ${STAGES.length}`}
          </span>
        </div>

        {stageIndex >= 0 ? (
          <div className="overflow-x-auto pb-1">
            <ol className="flex items-start min-w-[640px]">
              {STAGES.map((s, i) => {
                const done = i < stageIndex;
                const active = i === stageIndex;
                return (
                  <li key={s} className="flex-1 flex flex-col items-center relative">
                    {i > 0 && (
                      <span
                        className={`absolute top-3.5 right-1/2 w-full h-0.5 -z-0 ${
                          i <= stageIndex ? "bg-indigo-500" : "bg-gray-200"
                        }`}
                      />
                    )}
                    <span
                      className={`relative z-10 flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold border-2 transition-colors ${
                        done
                          ? "bg-indigo-500 border-indigo-500 text-white"
                          : active
                            ? "bg-white border-indigo-600 text-indigo-700 ring-4 ring-indigo-100"
                            : "bg-white border-gray-300 text-gray-400"
                      }`}
                    >
                      {done ? <FiCheck /> : i + 1}
                    </span>
                    <span
                      className={`mt-1.5 text-[11px] text-center leading-tight ${
                        active
                          ? "font-semibold text-indigo-700"
                          : done
                            ? "text-slate-600"
                            : "text-gray-400"
                      }`}
                    >
                      {toLabel(s)}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <span className="px-3 py-1 text-xs font-medium rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
            {toLabel(currentStage)}
          </span>
        )}
      </div>

      {/* Timeline */}
      {(timeline.start || timeline.end) && (
        <div className="mt-5 pt-4 border-t border-gray-100">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <FiCalendar className="text-slate-400" />
              Start: <span className="font-medium text-slate-800">{formatDate(timeline.start)}</span>
            </span>
            {remainingLabel && (
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  timeline.remaining < 0 ? "text-rose-600" : "text-slate-700"
                }`}
              >
                <FiClock />
                {remainingLabel}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <FiFlag className="text-slate-400" />
              End: <span className="font-medium text-slate-800">{formatDate(timeline.end)}</span>
            </span>
          </div>
          {timeline.valid && (
            <div className="mt-2">
              <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden">
                <motion.div
                  className={`h-full rounded-full ${
                    timeline.remaining < 0 ? "bg-rose-500" : "bg-indigo-500"
                  }`}
                  initial={{ width: 0 }}
                  animate={{ width: `${timeline.percent}%` }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500 text-right">
                {timeline.percent}% of schedule elapsed
              </p>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
};

export default React.memo(ProjectHeader);
