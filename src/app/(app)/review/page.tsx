"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { errorMessage } from "@/lib/errors";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { AccessDenied } from "@/components/access-denied";
import { formatPercent, periodLabel } from "@convex/lib/format";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  FileCheck2,
  Inbox,
  Lock,
  Trash2,
  Undo2,
  XCircle,
} from "lucide-react";
import type { AppRole } from "@convex/lib/types";
import { closingMonthKey } from "@convex/lib/periods";

type QueueRow = {
  ready: boolean;
  evidenceRequired: boolean;
  evidenceComplete: boolean;
  pendingEvidence: number;
  scoringBlocked: boolean;
};

/** Plain-language reasons a period's Approve button is blocked. */
function blockerReasons(items: QueueRow[], periodKey: string): string[] {
  const n = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
  const notReady = items.filter((i) => !i.ready);
  const awaiting = notReady.filter(
    (i) => i.evidenceRequired && !i.evidenceComplete && i.pendingEvidence > 0,
  ).length;
  const missing = notReady.filter(
    (i) => i.evidenceRequired && !i.evidenceComplete && i.pendingEvidence === 0,
  ).length;
  const dq = notReady.filter((i) => i.scoringBlocked).length;
  const reasons: string[] = [];
  if (awaiting > 0) reasons.push(`${n(awaiting, "KPI")} with evidence awaiting approval`);
  if (missing > 0) {
    reasons.push(`${n(missing, "KPI")} with no evidence for ${periodLabel(periodKey)}`);
  }
  if (dq > 0) reasons.push(`${n(dq, "KPI")} blocked by a data-quality issue`);
  return reasons;
}

export default function ReviewPage() {
  const me = useQuery(api.access.currentUser);
  const roles = (me?.roles ?? []) as AppRole[];
  const canView = roles.some((r) =>
    ["manager", "reviewer", "kpi_admin", "system_admin"].includes(r),
  );
  const canApprove = roles.some((r) =>
    ["manager", "kpi_admin", "system_admin"].includes(r),
  );

  const isAdmin = roles.some((r) => ["kpi_admin", "system_admin"].includes(r));

  const [view, setView] = useState<"pending" | "official" | "all">("pending");
  const queue = useQuery(api.approvals.reviewQueue, canView ? { view } : "skip");
  const approve = useMutation(api.approvals.approveEmployeePeriod);
  const reject = useMutation(api.approvals.rejectSubmission);
  const approveEvidence = useMutation(api.evidence.approveAllForAssignment);
  const deleteSubmission = useMutation(api.approvals.deleteSubmission);
  const recallRejection = useMutation(api.approvals.recallRejection);
  const recallApproval = useMutation(api.approvals.recallPeriodApproval);
  const recallEntry = useMutation(api.approvals.recallActivityApproval);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // KPI rows whose entry list is expanded (to pick an entry to return).
  const [openEntries, setOpenEntries] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{
    text: string;
    undo?: () => Promise<void>;
  } | null>(null);

  async function doUndo() {
    if (!notice?.undo) return;
    setBusy("undo");
    setError(null);
    try {
      await notice.undo();
      setNotice({
        text: "Recalled — the decision has been reversed and the employee notified.",
      });
    } catch (e) {
      setError(errorMessage(e, "Recall failed."));
    } finally {
      setBusy(null);
    }
  }

  async function doReject(assignmentId: string, periodKey: string, approvedCount = 0) {
    const reason = window.prompt(
      `Reject ALL entries for this KPI and period? Reason (required — it is emailed to the employee):${
        approvedCount > 0
          ? `

${approvedCount} already-approved ${approvedCount === 1 ? "entry is" : "entries are"} included and will also return to the employee for changes.`
          : ""
      }`,
    );
    if (!reason?.trim()) return;
    setBusy(assignmentId);
    setError(null);
    try {
      await reject({
        kpiAssignmentId: assignmentId as Id<"kpiAssignments">,
        periodKey,
        reason: reason.trim(),
      });
      setNotice({
        text: `Rejected — the ${periodKey} submission was returned to the employee and they have been notified.`,
        undo: async () => {
          await recallRejection({
            kpiAssignmentId: assignmentId as Id<"kpiAssignments">,
            periodKey,
          });
        },
      });
    } catch (e) {
      setError(errorMessage(e, "Rejection failed — refresh the queue and try again."));
    } finally {
      setBusy(null);
    }
  }

  async function doApproveEvidence(
    assignmentId: string,
    periodKey: string,
    pendingCount: number,
  ) {
    if (
      !window.confirm(
        `Approve ${pendingCount === 1 ? "the pending evidence item" : `all ${pendingCount} pending evidence items`} for ${periodLabel(periodKey)} without opening ${pendingCount === 1 ? "it" : "them"}?

Items on legal hold, scheduled for deletion or flagged by the malware scan are skipped. To check files first, open the KPI and use View.`,
      )
    ) {
      return;
    }
    setBusy(assignmentId);
    setError(null);
    try {
      const res = await approveEvidence({
        kpiAssignmentId: assignmentId as Id<"kpiAssignments">,
        periodKey,
      });
      const held =
        res.skipped > 0
          ? ` ${res.skipped} held item${res.skipped === 1 ? " was" : "s were"} skipped — decide ${res.skipped === 1 ? "it" : "them"} individually on the KPI page.`
          : "";
      setNotice({
        text:
          res.approved > 0
            ? `${res.approved} evidence item${res.approved === 1 ? "" : "s"} for ${periodLabel(periodKey)} approved — the employee has been notified.${held}`
            : `Nothing approved.${held}`,
      });
    } catch (e) {
      setError(errorMessage(e, "Evidence approval failed."));
    } finally {
      setBusy(null);
    }
  }

  async function doRecallEntry(
    assignmentId: string,
    entry: { id: string; title: string },
    periodKey: string,
  ) {
    const reason = window.prompt(
      `Return “${entry.title.slice(0, 80)}” (${periodLabel(periodKey)}) to the employee for changes? Its approval is withdrawn.

Only this entry is returned — other entries are untouched. The KPI goes back into the queue for re-approval. Reason (required — it is emailed to the employee):`,
    );
    if (!reason?.trim()) return;
    setBusy(assignmentId);
    setError(null);
    try {
      await recallEntry({
        activityIds: [entry.id as Id<"activities">],
        reason: reason.trim(),
      });
      setNotice({
        text: `Entry returned — “${entry.title.slice(0, 60)}” is back with the employee for changes and they have been notified.`,
      });
    } catch (e) {
      setError(
        errorMessage(e, "Could not return the entry — refresh the queue and try again."),
      );
    } finally {
      setBusy(null);
    }
  }

  async function doDelete(assignmentId: string, periodKey: string, objective: string) {
    const reason = window.prompt(
      `Delete the ${periodKey} submission for “${objective.slice(0, 80)}”?\n\nEvery entry AND the KPI's attached evidence are removed for the employee as well, and they are notified with this reason (required). If the period was already approved, the approval is recalled automatically first:`,
    );
    if (!reason?.trim()) return;
    setBusy(assignmentId);
    setError(null);
    try {
      await deleteSubmission({
        kpiAssignmentId: assignmentId as Id<"kpiAssignments">,
        periodKey,
        reason: reason.trim(),
      });
      setNotice({
        text: `Deleted — the ${periodKey} entries and attached evidence were removed and the employee notified.`,
      });
    } catch (e) {
      setError(errorMessage(e, "Deletion failed."));
    } finally {
      setBusy(null);
    }
  }

  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeId: string;
        employeeName: string;
        periodKey: string;
        items: NonNullable<typeof queue>;
      }
    >();
    for (const row of queue ?? []) {
      const key = `${row.employeeId}::${row.periodKey}`;
      const g = map.get(key) ?? {
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        periodKey: row.periodKey,
        items: [] as NonNullable<typeof queue>,
      };
      g.items.push(row);
      map.set(key, g);
    }
    return Array.from(map.values());
  }, [queue]);

  if (me === undefined) return <Skeleton className="h-64" />;
  if (!canView) return <AccessDenied />;

  async function doApprove(employeeId: string, periodKey: string) {
    setBusy(`${employeeId}::${periodKey}`);
    setError(null);
    try {
      await approve({
        employeeId: employeeId as Id<"employees">,
        periodKey,
        reason: "Period approved from review queue",
      });
      setNotice({
        text: `Period ${periodKey} approved — the official score is frozen and the employee notified.`,
        undo: async () => {
          await recallApproval({
            employeeId: employeeId as Id<"employees">,
            periodKey,
            reason: "Approved in error — recalled from the review queue",
          });
        },
      });
    } catch (e) {
      setError(errorMessage(e, "Approval failed."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Review & Approval Queue"
        description="Provisional measurements awaiting review. A period can only be approved once required evidence is approved and no data-quality issue blocks it — then its score is frozen into a reproducible snapshot."
      />

      <div className="flex items-center gap-2">
        <select
          value={view}
          onChange={(e) => setView(e.target.value as typeof view)}
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          aria-label="Filter the queue"
        >
          <option value="pending">Awaiting review</option>
          <option value="official">Approved (official)</option>
          <option value="all">All submissions</option>
        </select>
        {view !== "pending" && (
          <span className="text-xs text-muted-foreground">
            Approved submissions can be recalled for re-review, or deleted — deleting
            recalls the approval automatically.
          </span>
        )}
      </div>

      {error && (
        <Card className="border-critical/50 bg-critical/5">
          <CardContent className="p-3 text-sm text-critical">{error}</CardContent>
        </Card>
      )}

      {notice && (
        <Card className="border-success/50 bg-success/5" role="status" aria-live="polite">
          <CardContent className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
            <span className="flex-1">{notice.text}</span>
            {notice.undo && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy === "undo"}
                title="Recall this decision — it is reversed and the employee notified"
                onClick={doUndo}
              >
                Undo
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              aria-label="Dismiss"
              onClick={() => setNotice(null)}
            >
              <XCircle className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      )}

      {queue === undefined ? (
        <Skeleton className="h-48" />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<Inbox className="h-8 w-8" />}
          title="Nothing to review"
          description="Provisional measurements appear here as employees capture activities. Log an activity to see the review flow."
        />
      ) : (
        <div className="space-y-4">
          {groups.map((g) => {
            const allReady = g.items.every((i) => i.ready);
            const official = g.items.every((i) => i.isProvisional === false);
            // Quarter/year KPIs are approved with the month that closes them.
            const closingMonth = closingMonthKey(g.periodKey);
            const gk = `${g.employeeId}::${g.periodKey}`;
            const blockers =
              official || allReady ? [] : blockerReasons(g.items, g.periodKey);
            return (
              <Card key={gk}>
                <CardHeader className="flex-row items-center justify-between gap-4 space-y-0">
                  <div>
                    <CardTitle className="text-base">
                      <Link
                        href={`/employees/${g.employeeId}` as never}
                        className="hover:underline"
                      >
                        {g.employeeName}
                      </Link>{" "}
                      <span className="text-muted-foreground">
                        · {periodLabel(g.periodKey)}
                      </span>
                      {official && (
                        <Badge variant="success" className="ml-2 align-middle">
                          approved
                        </Badge>
                      )}
                    </CardTitle>
                    {blockers.length > 0 && (
                      <p className="mt-1 flex items-start gap-1.5 text-xs text-warning">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>Can&apos;t approve yet: {blockers.join("; ")}.</span>
                      </p>
                    )}
                  </div>
                  {canApprove &&
                    (official ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === gk}
                        title="Reopen this period for re-review — the frozen score is recalled and the employee notified"
                        onClick={async () => {
                          const reason = window.prompt(
                            `Recall the ${g.periodKey} approval for ${g.employeeName}?\n\nThe frozen score is removed, their submissions return to review, and they are notified. Reason (optional):`,
                          );
                          if (reason === null) return;
                          setBusy(gk);
                          setError(null);
                          try {
                            const res = await recallApproval({
                              employeeId: g.employeeId as Id<"employees">,
                              periodKey: g.periodKey,
                              reason: reason.trim() || undefined,
                            });
                            const frozenElsewhere =
                              res.alsoFrozenIn.length > 0
                                ? ` Note: the approved ${res.alsoFrozenIn.map((p) => periodLabel(p)).join(", ")} score still includes the earlier value — recall and re-approve ${res.alsoFrozenIn.length === 1 ? "that month" : "those months"} to update ${res.alsoFrozenIn.length === 1 ? "it" : "them"}.`
                                : "";
                            setNotice({
                              text: `Approval recalled — ${periodLabel(g.periodKey)} is back under review (rescored against the current KPI settings) and ${g.employeeName} has been notified.${frozenElsewhere}`,
                            });
                          } catch (e) {
                            setError(errorMessage(e, "Recall failed."));
                          } finally {
                            setBusy(null);
                          }
                        }}
                      >
                        <Undo2 className="h-4 w-4" /> Recall approval
                      </Button>
                    ) : closingMonth ? (
                      <span
                        className="max-w-xs text-right text-xs text-muted-foreground"
                        title="Quarterly and annual KPIs are frozen by the month approval that closes their period"
                      >
                        Approved with {periodLabel(closingMonth)} — approve that month
                        {` (recall it first if it's already approved).`}
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant={allReady ? "default" : "outline"}
                        disabled={!allReady || busy === gk}
                        title={
                          blockers.length > 0
                            ? `Blocked: ${blockers.join("; ")}`
                            : "Approve the period — the score is frozen and the employee notified"
                        }
                        onClick={() => doApprove(g.employeeId, g.periodKey)}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {allReady ? "Approve period" : "Blocked"}
                      </Button>
                    ))}
                </CardHeader>
                <CardContent className="space-y-2">
                  {g.items.map((i) => (
                    <div
                      key={i.measurementId}
                      className="space-y-1.5 rounded-md border border-border p-2.5 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          href={`/kpi/${i.assignmentId}` as never}
                          className="max-w-md font-medium text-accent hover:underline"
                        >
                          {i.objective}
                        </Link>
                        <div className="flex items-center gap-2">
                          {i.kpiCategory === "non_core" && (
                            <Badge variant="info">non-core</Badge>
                          )}
                          {i.isProvisional === false && (
                            <Badge variant="success">official</Badge>
                          )}
                          <span className="tabular text-muted-foreground">
                            {i.cappedAttainment === null
                              ? "—"
                              : formatPercent(i.cappedAttainment)}
                          </span>
                          <StatusBadge status={i.status as never} />
                          {i.evidenceRequired &&
                            (i.evidenceComplete ? (
                              <Badge
                                variant="success"
                                title={`Approved evidence covers ${periodLabel(i.periodKey)}`}
                              >
                                evidence ✓
                              </Badge>
                            ) : i.pendingEvidence > 0 ? (
                              <>
                                <Badge variant="info">
                                  evidence submitted ({i.pendingEvidence})
                                </Badge>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy === i.assignmentId}
                                  title={`Approve the ${i.pendingEvidence} pending evidence item${i.pendingEvidence === 1 ? "" : "s"} for ${periodLabel(i.periodKey)} — the employee is notified`}
                                  onClick={() =>
                                    doApproveEvidence(
                                      i.assignmentId,
                                      i.periodKey,
                                      i.pendingEvidence,
                                    )
                                  }
                                >
                                  <FileCheck2 className="h-4 w-4" /> Approve evidence
                                </Button>
                              </>
                            ) : (
                              <Badge
                                variant="warning"
                                title={
                                  i.evidenceElsewhere.length > 0
                                    ? `Approved evidence exists only for: ${i.evidenceElsewhere.map((p) => periodLabel(p)).join(", ")}. Evidence counts toward the period it is tagged with (untagged files: their work-date, else upload month).`
                                    : "No evidence has been approved for this KPI yet."
                                }
                              >
                                no evidence for {periodLabel(i.periodKey)}
                              </Badge>
                            ))}
                          {i.evidenceRequired &&
                            !i.evidenceComplete &&
                            i.wrongPeriodEvidence > 0 && (
                              <Link href={`/kpi/${i.assignmentId}` as never}>
                                <Badge
                                  variant="warning"
                                  title={`${i.wrongPeriodEvidence} evidence item${i.wrongPeriodEvidence === 1 ? " is" : "s are"} on this KPI tagged to ${i.wrongPeriods.map((p) => periodLabel(p)).join(", ")}, where no work is logged. If ${i.wrongPeriodEvidence === 1 ? "it belongs" : "they belong"} to ${periodLabel(i.periodKey)}, open the KPI and change the period.`}
                                >
                                  <AlertTriangle className="h-3 w-3" /> wrong period?
                                  tagged{" "}
                                  {i.wrongPeriods.map((p) => periodLabel(p)).join(", ")}
                                </Badge>
                              </Link>
                            )}
                          {i.evidenceRequired && i.lateEvidence > 0 && (
                            <Badge
                              variant="warning"
                              title="Evidence for this period was uploaded after its evidence deadline — it still counts"
                            >
                              evidence late ({i.lateEvidence})
                            </Badge>
                          )}
                          {i.duplicateEvidence > 0 && (
                            <Badge
                              variant="warning"
                              title="The same file was also uploaded by another employee — check it in the Evidence Centre"
                            >
                              duplicate evidence ({i.duplicateEvidence})
                            </Badge>
                          )}
                          {!i.cadenceCompliant && (
                            <Badge variant="warning">submitted late</Badge>
                          )}
                          {i.scoringBlocked && (
                            <Badge variant="critical">
                              <Lock className="h-3 w-3" /> DQ blocked
                            </Badge>
                          )}
                          {canApprove && i.isProvisional !== false && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-muted-foreground hover:text-critical"
                              disabled={busy === i.assignmentId}
                              title="Reject ALL entries for this KPI and period (approved ones included) — they go back to the employee with your reason"
                              onClick={() =>
                                doReject(
                                  i.assignmentId,
                                  i.periodKey,
                                  i.approvedEntryCount,
                                )
                              }
                            >
                              <XCircle className="h-4 w-4" /> Reject all
                            </Button>
                          )}
                          {canApprove &&
                            i.isProvisional === false &&
                            i.approvedEntryCount > 0 && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-muted-foreground hover:text-critical"
                                disabled={busy === i.assignmentId}
                                title={
                                  i.approvedEntryCount === 1
                                    ? "Return this KPI's approved entry to the employee for changes — other KPIs stay approved (reason required; audited and notified)"
                                    : "Choose which approved entry to return to the employee for changes — the others stay approved"
                                }
                                onClick={() => {
                                  const approved = i.entries.filter(
                                    (e) => e.status === "approved",
                                  );
                                  if (
                                    i.approvedEntryCount === 1 &&
                                    approved.length === 1
                                  ) {
                                    void doRecallEntry(
                                      i.assignmentId,
                                      approved[0]!,
                                      i.periodKey,
                                    );
                                  } else {
                                    setOpenEntries((prev) =>
                                      new Set(prev).add(i.measurementId),
                                    );
                                  }
                                }}
                              >
                                <Undo2 className="h-4 w-4" />
                                {i.approvedEntryCount === 1
                                  ? "Return entry"
                                  : "Return an entry…"}
                              </Button>
                            )}
                          {isAdmin && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-muted-foreground hover:text-critical"
                              disabled={busy === i.assignmentId}
                              title="Delete this submission and its attached evidence — removed for the employee too; they are notified with your reason (audited)"
                              onClick={() =>
                                doDelete(i.assignmentId, i.periodKey, i.objective)
                              }
                            >
                              <Trash2 className="h-4 w-4" /> Delete
                            </Button>
                          )}
                        </div>
                      </div>
                      {/* What the employee self-reported, before trusting the
                          computed number — expandable to the raw entries. */}
                      <details
                        className="group"
                        open={openEntries.has(i.measurementId)}
                        onToggle={(ev) => {
                          const isOpen = (ev.currentTarget as HTMLDetailsElement).open;
                          setOpenEntries((prev) => {
                            if (prev.has(i.measurementId) === isOpen) return prev;
                            const next = new Set(prev);
                            if (isOpen) next.add(i.measurementId);
                            else next.delete(i.measurementId);
                            return next;
                          });
                        }}
                      >
                        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1.5 text-xs text-muted-foreground [&::-webkit-details-marker]:hidden">
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" />
                          <span className="font-medium text-foreground/80">
                            Self-reported:
                          </span>
                          <span>{i.selfReported}</span>
                          <span>
                            · {i.entryCount} entr{i.entryCount === 1 ? "y" : "ies"}
                          </span>
                        </summary>
                        {i.entries.length > 0 && (
                          <ul className="mt-1.5 space-y-1 border-l-2 border-border pl-4">
                            {i.entries.map((e) => (
                              <li
                                key={e.id}
                                className="flex flex-wrap items-baseline gap-x-2 text-xs"
                              >
                                <span className="tabular text-muted-foreground">
                                  {new Date(e.activityAt).toLocaleDateString("en-GB", {
                                    day: "2-digit",
                                    month: "short",
                                    timeZone: "Africa/Lagos",
                                  })}
                                </span>
                                <span className="max-w-sm truncate">{e.title}</span>
                                <span className="tabular font-medium">{e.values}</span>
                                <span className="text-muted-foreground">{e.status}</span>
                                {canApprove && e.status === "approved" && (
                                  <button
                                    type="button"
                                    className="inline-flex items-center gap-1 text-muted-foreground underline-offset-2 hover:text-critical hover:underline disabled:opacity-50"
                                    disabled={busy === i.assignmentId}
                                    title="Return THIS entry only — its approval is withdrawn and it goes back to the employee for changes; other entries stay as they are (reason required; audited and notified)"
                                    onClick={() =>
                                      doRecallEntry(i.assignmentId, e, i.periodKey)
                                    }
                                  >
                                    <Undo2 className="h-3 w-3" /> Return
                                  </button>
                                )}
                              </li>
                            ))}
                            {i.entryCount > i.entries.length && (
                              <li className="text-xs text-muted-foreground">
                                … {i.entryCount - i.entries.length} more — open the KPI
                                for the full list
                              </li>
                            )}
                          </ul>
                        )}
                      </details>
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
