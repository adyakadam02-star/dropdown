import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ShieldCheck,
  SlackLogo,
  PaperPlaneTilt,
  FloppyDisk,
  Info,
} from "@phosphor-icons/react";
import { api } from "@/lib/api";

export default function Settings() {
  const [url, setUrl] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/settings");
        setUrl(data.slack_webhook_url || "");
        setEnabled(!!data.slack_enabled);
      } catch (e) {
        toast.error("Failed to load settings");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/settings", {
        slack_webhook_url: url.trim(),
        slack_enabled: enabled,
      });
      toast.success("Settings saved");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      await api.post("/settings/slack/test");
      toast.success("Test alert sent — check your Slack channel");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Test failed");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-8" data-testid="settings-page">
      <header>
        <div className="overline mb-3">System · Alerts</div>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tighter leading-none">
          Settings
        </h1>
        <p className="text-zinc-600 mt-3 max-w-2xl">
          Configure a Slack Incoming Webhook to receive an alert the moment any
          column crosses the <strong>10% drift threshold</strong> during a rule
          execution.
        </p>
      </header>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-8 border border-zinc-950 p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-zinc-950 text-white grid place-items-center">
              <SlackLogo size={20} weight="fill" />
            </div>
            <div>
              <div className="font-display text-xl font-bold tracking-tight">
                Slack drift alerts
              </div>
              <div className="overline text-[10px]">
                Global · Fires only when drift ≥ 10%
              </div>
            </div>
          </div>

          {loading ? (
            <div className="font-mono text-xs text-zinc-500">Loading…</div>
          ) : (
            <>
              <div>
                <label className="overline block mb-2">
                  Incoming webhook URL
                </label>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://hooks.slack.com/services/T.../B.../..."
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                  data-testid="slack-webhook-input"
                />
                <div className="mt-2 flex items-start gap-2 text-xs text-zinc-500">
                  <Info size={14} className="mt-0.5 shrink-0" />
                  <span>
                    Create at Slack → Apps → <em>Incoming Webhooks</em> → Add to
                    Slack → pick a channel → copy the URL.
                  </span>
                </div>
              </div>

              <label className="flex items-start gap-3 cursor-pointer border-t border-zinc-200 pt-4">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[#002FA7]"
                  data-testid="slack-enabled-toggle"
                />
                <div>
                  <div className="font-semibold">
                    Enable drift alerts
                  </div>
                  <div className="text-xs text-zinc-500 mt-1">
                    When on, any rule execution with at least one drifted column
                    (fail rate &gt; 10%) posts a Block Kit alert to your channel.
                  </div>
                </div>
              </label>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  className="brutal-btn brutal-btn-primary"
                  onClick={save}
                  disabled={saving}
                  data-testid="save-settings-btn"
                >
                  <FloppyDisk size={14} weight="bold" />
                  {saving ? "Saving…" : "Save settings"}
                </button>
                <button
                  className="brutal-btn"
                  onClick={sendTest}
                  disabled={testing || !url.trim()}
                  data-testid="test-alert-btn"
                >
                  <PaperPlaneTilt size={14} weight="bold" />
                  {testing ? "Sending…" : "Send test alert"}
                </button>
              </div>
            </>
          )}
        </div>

        <div className="col-span-12 lg:col-span-4 space-y-4">
          <div className="border border-zinc-950 p-5 bg-zinc-950 text-white">
            <div className="flex items-center gap-2 mb-3">
              <ShieldCheck
                size={18}
                weight="fill"
                className="text-emerald-400"
              />
              <span className="overline text-emerald-400">
                What Slack sees
              </span>
            </div>
            <p className="text-zinc-300 text-sm leading-relaxed">
              Only metadata: dataset name, drifted column names, fail-rate
              percentages, and a link back to the analysis. Never raw values.
            </p>
          </div>

          <div className="border border-zinc-950 p-5">
            <div className="overline mb-2">Alert payload example</div>
            <pre className="terminal-block text-[11px]">
{`🚨 Pattern drift detected
Dataset:        orders.csv
Overall pass:   68.2%
Drift columns:  2 / 4
   • email  fail rate 12.4%
   • phone  fail rate 27.1%
[ Open analysis ]`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
