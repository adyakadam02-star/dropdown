import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowLeft,
  Play,
  Warning,
  CheckCircle,
  TrendUp,
} from "@phosphor-icons/react";
import { executeRules } from "@/lib/api";

const SAMPLE = `order_id,phone,email,zip
ORD-1001,415-555-4444,new.user@acme.io,94103
ORD-BAD,abc-def-ghij,bad@,ZZZZZ
ORD-1003,415-555-1010,ok@acme.io,94111`;

export default function ExecuteRules() {
  const { id } = useParams();
  const [csv, setCsv] = useState(SAMPLE);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [slackAlert, setSlackAlert] = useState(null);

  const run = async () => {
    setBusy(true);
    try {
      const r = await executeRules(id, csv);
      setResult(r.execution);
      setSlackAlert(r.slack_alert || null);
      if (r.slack_alert?.sent) toast.success("Rules executed · Slack alert fired");
      else if (r.slack_alert?.error) toast.warning(`Rules executed · Slack error: ${r.slack_alert.error}`);
      else toast.success("Rules executed");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Execution failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8" data-testid="execute-rules-page">
      <div>
        <Link
          to={`/analysis/${id}`}
          className="overline inline-flex items-center gap-2 text-zinc-500 hover:text-zinc-950"
          data-testid="back-analysis-link"
        >
          <ArrowLeft size={12} weight="bold" /> Analysis
        </Link>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tighter mt-3">
          Execute rules · Drift check
        </h1>
        <p className="text-zinc-600 mt-3 max-w-2xl">
          Paste a fresh sample of the same schema. We'll apply the published DQ
          rules and flag columns whose failure rate exceeds 10% as drift.
        </p>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-7 space-y-3">
          <label className="overline block">New CSV sample</label>
          <textarea
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            rows={14}
            className="w-full border border-zinc-950 p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
            data-testid="execute-csv-textarea"
          />
          <button
            className="brutal-btn brutal-btn-primary"
            disabled={busy}
            onClick={run}
            data-testid="execute-run-btn"
          >
            <Play size={14} weight="bold" />
            {busy ? "Running…" : "Run rule execution"}
          </button>
        </div>

        <div className="col-span-12 lg:col-span-5">
          {result ? (
            <div
              className="space-y-4"
              data-testid="execution-result"
            >
              <div className="grid grid-cols-3 border border-zinc-950">
                <div className="p-4 border-r border-zinc-950">
                  <div className="overline text-[10px] mb-1">Checks</div>
                  <div className="font-display text-2xl font-bold tabular-nums">
                    {result.total_checks}
                  </div>
                </div>
                <div className="p-4 border-r border-zinc-950">
                  <div className="overline text-[10px] mb-1">Failures</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-[#FF2B2B]">
                    {result.total_failures}
                  </div>
                </div>
                <div className="p-4">
                  <div className="overline text-[10px] mb-1">Pass rate</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-emerald-600">
                    {(result.overall_pass_rate * 100).toFixed(1)}%
                  </div>
                </div>
              </div>

              {slackAlert && slackAlert.attempted && (
                <div
                  className={`border p-3 flex items-center gap-2 font-mono text-xs ${
                    slackAlert.sent
                      ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                      : "border-[#FF2B2B] bg-red-50 text-red-900"
                  }`}
                  data-testid="slack-alert-status"
                >
                  {slackAlert.sent
                    ? "🚨 Drift detected — Slack alert delivered to your channel."
                    : `Slack alert failed: ${slackAlert.error}`}
                </div>
              )}

              {result.columns.map((c) => (
                <div
                  key={c.column}
                  className="border border-zinc-950 p-4"
                  data-testid={`execute-column-${c.column}`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <div className="overline text-[10px]">Column</div>
                      <div className="font-display font-bold">{c.column}</div>
                    </div>
                    {c.drift_detected ? (
                      <span
                        className="font-mono text-[11px] px-2 py-1 bg-[#FF2B2B] text-white inline-flex items-center gap-1"
                        data-testid={`drift-${c.column}`}
                      >
                        <TrendUp size={12} weight="bold" /> DRIFT
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] px-2 py-1 bg-emerald-600 text-white inline-flex items-center gap-1">
                        <CheckCircle size={12} weight="bold" /> STABLE
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 font-mono text-xs">
                    {(c.checks || []).map((chk) => (
                      <div
                        key={chk.rule_id}
                        className="flex justify-between border-t border-zinc-200 pt-1"
                      >
                        <span className="text-zinc-700">
                          {chk.type}{" "}
                          <span className="text-zinc-400">
                            [{chk.severity}]
                          </span>
                        </span>
                        <span
                          className={
                            chk.failures > 0
                              ? "text-[#FF2B2B]"
                              : "text-emerald-700"
                          }
                        >
                          {chk.failures}/{chk.checks_run} fail ·{" "}
                          {(chk.pass_rate * 100).toFixed(1)}% pass
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="border border-dashed border-zinc-400 p-8 text-center">
              <Warning size={28} className="mx-auto text-zinc-400" />
              <div className="font-mono text-xs text-zinc-500 mt-2">
                No execution yet. Run the rules to see results.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
