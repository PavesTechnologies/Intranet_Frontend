// src/components/MyWork/FilterBar.jsx
import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, X, Check, User, Users } from "lucide-react";
import { useMyWorkStore } from "../../pages/Projects/MyWork/hooks/myWorkStore";
import { TYPE_CONFIG, PRIORITY_CONFIG } from "../../pages/Projects/MyWork/utils/myWorkUtils";

const MultiSelect = ({ label, options, selected, onChange, emptyText = "No options" }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const toggle = (value) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 h-9 px-3 rounded-lg border text-sm font-medium transition-colors
          ${selected.length > 0
            ? "bg-indigo-50 border-indigo-300 text-indigo-700"
            : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}
      >
        {label}
        {selected.length > 0 && (
          <span className="bg-indigo-600 text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center">
            {selected.length}
          </span>
        )}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 min-w-[200px] max-h-72 overflow-y-auto py-1">
          {options.length === 0 && <div className="px-3 py-2 text-xs text-slate-400">{emptyText}</div>}
          {options.map(({ value, label: optLabel, color }) => {
            const checked = selected.includes(value);
            return (
              <button
                type="button"
                key={value}
                onClick={() => toggle(value)}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-slate-50 transition-colors"
              >
                <span className={`flex items-center justify-center w-4 h-4 rounded border shrink-0
                  ${checked ? "bg-indigo-600 border-indigo-600" : "border-slate-300 bg-white"}`}>
                  {checked && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                </span>
                {color && <span className={`w-2 h-2 rounded-full flex-shrink-0 ${color}`} />}
                <span className={`truncate ${checked ? "text-indigo-700 font-medium" : "text-slate-700"}`}>{optLabel}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const ViewTab = ({ active, onClick, icon: Icon, label, count }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex items-center gap-2 h-8 px-3 rounded-md text-sm font-medium transition-colors
      ${active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
  >
    <Icon className="w-4 h-4" />
    {label}
    {typeof count === "number" && (
      <span className={`text-[11px] font-semibold px-1.5 rounded-full
        ${active ? "bg-indigo-100 text-indigo-700" : "bg-slate-200 text-slate-600"}`}>
        {count}
      </span>
    )}
  </button>
);

export default function FilterBar({ projects, memberCount, managerCount }) {
  const {
    selectedProjects,   setSelectedProjects,
    selectedTypes,      setSelectedTypes,
    selectedPriorities, setSelectedPriorities,
    viewMode, setViewMode,
    activeChip, clearFilters,
  } = useMyWorkStore();

  const projectOptions = (projects || []).map((g) => ({ value: g.projectId, label: g.projectName }));

  const typeOptions = Object.entries(TYPE_CONFIG)
    .filter(([k]) => ["TASK", "STORY", "BUG"].includes(k))
    .map(([value, cfg]) => ({ value, label: cfg.label, color: cfg.dot }));

  const priorityOptions = Object.entries(PRIORITY_CONFIG).map(([value, cfg]) => ({ value, label: cfg.label }));

  const hasFilters = selectedProjects.length > 0 || selectedTypes.length > 0
    || selectedPriorities.length > 0 || !!activeChip;

  const switchView = (mode) => {
    if (mode === viewMode) return;
    // Project ids differ between views — drop the project filter on switch
    setSelectedProjects([]);
    setViewMode(mode);
  };

  return (
    <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-5">
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
        <ViewTab active={viewMode === "member"}  onClick={() => switchView("member")}  icon={User}  label="Assigned to me" count={memberCount} />
        <ViewTab active={viewMode === "manager"} onClick={() => switchView("manager")} icon={Users} label="As Project Manager" count={managerCount} />
      </div>

      <div className="flex items-center gap-2 flex-wrap lg:ml-auto">
        <MultiSelect label="Projects" options={projectOptions} selected={selectedProjects} onChange={setSelectedProjects} emptyText="No projects" />
        <MultiSelect label="Type"     options={typeOptions}    selected={selectedTypes}    onChange={setSelectedTypes} />
        <MultiSelect label="Priority" options={priorityOptions} selected={selectedPriorities} onChange={setSelectedPriorities} />

        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="flex items-center gap-1 h-9 px-3 rounded-lg text-xs font-medium text-slate-500
              hover:text-red-600 hover:bg-red-50 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
