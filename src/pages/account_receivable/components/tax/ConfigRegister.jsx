import { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Pencil, CopyPlus } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import ARTable from "../common/ARTable";
import ARClearFiltersButton from "../common/ARClearFiltersButton";
import { RegisterCard } from "../receivables/ConsoleUI";
import { FilterSelect, NumberedPagination } from "../receivables/ReceivablesWidgets";
import { ErrorBanner } from "../inbox/InboxUI";
import SearchInput from "../../../../components/filter/Searchbar";
import { useReportQuery } from "../reporting/useReporting";
import { ApprovalPill, RecordPanel, TaxFormDialog, approvalFilterOptions, matchesApprovalFilter } from "./TaxUI";

const PAGE_SIZE = 15;

/** An APPROVED record is never edited on the backend: a change is a new version (new effective dates). */
export const isEditable = (record) => record?.approval?.approvalStatus !== "APPROVED";

/**
 * Register of one maker-checker tax configuration type: list, search, status
 * filter, detail panel (approval, history, documents), create / edit / new
 * version. Everything is loaded from and saved to the backend; a saved record
 * is PENDING_APPROVAL until a Finance Manager (not the maker) approves it.
 *
 * config: { resource, noun, title, subtitle, load({signal}), create(values),
 *   update(id, values), fields(values) | fields, toForm(record), newVersion(record),
 *   columns: [{ key, header, render(record) }], searchText(record),
 *   details(record), panelTitle(record), panelSubtitle(record), panelActions(record, ctx),
 *   documents(record, ctx), extraFilter: { label, options, test(record, value) },
 *   intro, canEdit: bool (default true), editableOverride(record) }
 */
export default function ConfigRegister({ config, roles, headerExtra, toolbarExtra, rowsTransform, createRequest, onRecordsChange }) {
  const query = useReportQuery((opts) => config.load(opts), config.resource);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [extra, setExtra] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(null); // { mode: create|edit|version, record, initial }
  const [overrides, setOverrides] = useState({}); // id → record returned by the backend after an action

  const records = useMemo(() => {
    const list = (query.data || []).map((r) => overrides[r.id] || r);
    const added = Object.values(overrides).filter((r) => !list.some((x) => x.id === r.id));
    const all = [...added, ...list];
    return rowsTransform ? rowsTransform(all) : all;
  }, [query.data, overrides, rowsTransform]);

  const filtered = records.filter((r) => {
    const q = search.trim().toLowerCase();
    return (
      (!q || String(config.searchText(r) || "").toLowerCase().includes(q)) &&
      matchesApprovalFilter(r, status) &&
      (!config.extraFilter || !extra || config.extraFilter.test(r, extra))
    );
  });
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Opens the create form from outside (e.g. "Create profile" for a customer without one), prefilled.
  useEffect(() => {
    if (createRequest?.nonce) setForm({ mode: "create", initial: { ...(config.initialForm ? config.initialForm() : {}), ...createRequest.initial } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createRequest?.nonce]);

  useEffect(() => {
    if (!query.loading) onRecordsChange?.(records);
  }, [records, query.loading, onRecordsChange]);
  const selected = records.find((r) => r.id === selectedId) || null;

  const remember = (record) => {
    if (record?.id) setOverrides((o) => ({ ...o, [record.id]: record }));
  };

  const fields = typeof config.fields === "function" ? config.fields : () => config.fields;
  const canEdit = config.canEdit !== false;

  const submit = async (values) => {
    const saved =
      form.mode === "edit" ? await config.update(form.record.id, values) : await config.create(values);
    remember(saved);
    showStatusToast(
      `${config.noun} saved and sent for approval. It is used only after a Finance Manager approves it.`,
      "success"
    );
    setForm(null);
    setSelectedId(saved?.id || null);
  };

  const columns = [...config.columns, { key: "__status", header: "Status", render: (r) => <ApprovalPill approval={r.approval} /> }];
  const tableRows = pageRows.map((r) => ({
    onRowClick: () => setSelectedId(r.id),
    ...Object.fromEntries(columns.map((c) => [c.key, c.render(r)])),
  }));

  const editAction = (r) => {
    if (!canEdit) return null;
    if (isEditable(r)) {
      return (
        <Button variant="outline" size="small" onClick={() => setForm({ mode: "edit", record: r, initial: config.toForm(r) })}>
          <Pencil className="h-3.5 w-3.5" /> Edit
        </Button>
      );
    }
    if (!config.newVersion) return null;
    return (
      <Button variant="outline" size="small" onClick={() => setForm({ mode: "version", record: r, initial: config.newVersion(r) })}>
        <CopyPlus className="h-3.5 w-3.5" /> New version
      </Button>
    );
  };

  const formTitle = form ? `${form.mode === "edit" ? "Edit" : form.mode === "version" ? "New version of" : "New"} ${config.noun}` : "";

  return (
    <>
      <RegisterCard
        title={config.title}
        subtitle={config.subtitle}
        wideToolbar
        toolbar={
          <>
            <div className="w-full sm:w-56">
              <SearchInput
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={config.searchPlaceholder || "Search"}
              />
            </div>
            <FilterSelect
              label="Approval status"
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
              options={approvalFilterOptions}
            />
            {config.extraFilter && (
              <FilterSelect
                label={config.extraFilter.label}
                value={extra}
                onChange={(v) => {
                  setExtra(v);
                  setPage(1);
                }}
                options={config.extraFilter.options}
              />
            )}
            {(search || status || extra) && (
              <ARClearFiltersButton
                onClick={() => {
                  setSearch("");
                  setStatus("");
                  setExtra("");
                }}
              />
            )}
            {toolbarExtra}
            <Button variant="outline" size="small" onClick={query.reload} disabled={query.loading} aria-label={`Refresh ${config.title}`}>
              <RefreshCw className={`h-3.5 w-3.5 ${query.loading ? "animate-spin" : ""}`} />
            </Button>
            <Button variant="primary" size="small" onClick={() => setForm({ mode: "create", initial: config.initialForm ? config.initialForm() : {} })}>
              <Plus className="h-3.5 w-3.5" /> New {config.noun}
            </Button>
          </>
        }
        footer={filtered.length > PAGE_SIZE ? <NumberedPagination page={page} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} /> : null}
      >
        {headerExtra}
        {query.error ? (
          <ErrorBanner message={query.error} onRetry={query.reload} />
        ) : (
          <ARTable
            headers={columns.map((c) => c.header)}
            columns={columns.map((c) => c.key)}
            rows={tableRows}
            loading={query.loading}
            bare
            emptyMessage={records.length === 0 ? config.emptyMessage || `No ${config.noun} has been configured yet.` : "Nothing matches these filters."}
          />
        )}
      </RegisterCard>

      <RecordPanel
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        title={selected ? config.panelTitle(selected) : ""}
        subtitle={selected && config.panelSubtitle ? config.panelSubtitle(selected) : undefined}
        record={selected}
        details={selected ? config.details(selected) : []}
        resource={config.resource}
        roles={roles}
        onChanged={remember}
        actions={
          selected ? (
            <>
              {editAction(selected)}
              {config.panelActions?.(selected, { remember })}
            </>
          ) : null
        }
        documents={selected && config.documents ? config.documents(selected, { remember }) : undefined}
        extra={selected && config.panelExtra ? config.panelExtra(selected) : null}
      />

      <TaxFormDialog
        open={Boolean(form)}
        title={formTitle}
        intro={
          form?.mode === "version"
            ? "An approved record is never changed. Enter the new values with new effective dates; the new version needs approval and must not overlap another approved version."
            : config.intro
        }
        fields={fields(form?.initial || {}, form)}
        initial={form?.initial}
        onSubmit={submit}
        onClose={() => setForm(null)}
        submitText={form?.mode === "edit" ? "Save and resubmit" : "Save and submit for approval"}
      />
    </>
  );
}
