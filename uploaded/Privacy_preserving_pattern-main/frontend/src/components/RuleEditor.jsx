import { useState } from "react";
import { toast } from "sonner";
import {
  Pencil,
  Plus,
  Trash,
  Check,
  X,
  Power,
} from "@phosphor-icons/react";
import { updateRules } from "@/lib/api";

function newRule(column) {
  return {
    id: `${column}_custom_${Date.now()}`,
    column,
    type: "regex_match",
    regex: "",
    description: "Custom rule",
    severity: "warning",
    enabled: true,
  };
}

export default function RuleEditor({ analysisId, column, initialRules, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [rules, setRules] = useState(
    (initialRules || []).map((r) => ({ enabled: true, ...r }))
  );
  const [saving, setSaving] = useState(false);

  const update = (i, patch) => {
    setRules((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  };
  const remove = (i) => setRules((rs) => rs.filter((_, idx) => idx !== i));
  const add = () => setRules((rs) => [...rs, newRule(column)]);

  const save = async () => {
    // strip fields that don't apply to type
    const cleaned = rules.map((r) => {
      const base = {
        id: r.id,
        type: r.type,
        description: r.description || "",
        severity: r.severity || "warning",
        enabled: !!r.enabled,
      };
      if (r.type === "regex_match") base.regex = r.regex || "";
      if (r.type === "length_range") {
        base.min = Number(r.min ?? 0);
        base.max = Number(r.max ?? 0);
      }
      return base;
    });
    setSaving(true);
    try {
      const data = await updateRules(analysisId, column, cleaned);
      toast.success("Rules updated");
      setEditing(false);
      onSaved?.(data.rules);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <div className="space-y-2">
        {(rules || []).map((r) => (
          <div
            key={r.id}
            className={`border border-zinc-300 bg-white p-3 flex flex-wrap items-center gap-3 ${
              r.enabled === false ? "opacity-50" : ""
            }`}
            data-testid={`rule-${r.id}`}
          >
            <span
              className={`font-mono text-[10px] px-2 py-0.5 border ${
                r.severity === "error"
                  ? "border-[#FF2B2B] text-[#FF2B2B]"
                  : "border-[#FFB800] text-[#8a5b00]"
              } uppercase tracking-widest`}
            >
              {r.severity}
            </span>
            <span className="font-mono text-xs px-2 py-0.5 bg-zinc-950 text-white">
              {r.type}
            </span>
            <span className="text-sm text-zinc-800 flex-1">
              {r.description}
            </span>
            {r.regex && (
              <span className="font-mono text-[11px] text-zinc-500 truncate max-w-[260px]">
                {r.regex}
              </span>
            )}
            {r.enabled === false && (
              <span className="font-mono text-[10px] px-2 py-0.5 bg-zinc-200">
                DISABLED
              </span>
            )}
          </div>
        ))}
        <button
          className="brutal-btn text-xs mt-2"
          onClick={() => setEditing(true)}
          data-testid={`edit-rules-${column}`}
        >
          <Pencil size={12} weight="bold" />
          Edit rules
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid={`rule-editor-${column}`}>
      {rules.map((r, i) => (
        <div
          key={r.id + i}
          className="border border-zinc-950 p-3 space-y-2 bg-white"
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              className={`brutal-btn text-[11px] ${
                r.enabled === false ? "" : "brutal-btn-primary"
              }`}
              onClick={() => update(i, { enabled: !r.enabled })}
              data-testid={`toggle-${r.id}`}
            >
              <Power size={11} weight="bold" />
              {r.enabled === false ? "OFF" : "ON"}
            </button>
            <select
              value={r.type}
              onChange={(e) => update(i, { type: e.target.value })}
              className="border border-zinc-950 px-2 py-1 font-mono text-xs"
              data-testid={`type-${r.id}`}
            >
              <option value="regex_match">regex_match</option>
              <option value="length_range">length_range</option>
              <option value="not_null">not_null</option>
            </select>
            <select
              value={r.severity || "warning"}
              onChange={(e) => update(i, { severity: e.target.value })}
              className="border border-zinc-950 px-2 py-1 font-mono text-xs"
            >
              <option value="warning">warning</option>
              <option value="error">error</option>
            </select>
            <input
              type="text"
              value={r.id}
              onChange={(e) => update(i, { id: e.target.value })}
              className="border border-zinc-300 px-2 py-1 font-mono text-xs flex-1 min-w-[160px]"
              placeholder="rule id"
            />
            <button
              className="brutal-btn brutal-btn-danger text-[11px]"
              onClick={() => remove(i)}
              data-testid={`remove-${r.id}`}
            >
              <Trash size={11} weight="bold" />
            </button>
          </div>
          <input
            type="text"
            value={r.description || ""}
            onChange={(e) => update(i, { description: e.target.value })}
            placeholder="Description shown in the results"
            className="w-full border border-zinc-300 px-2 py-1 text-sm"
          />
          {r.type === "regex_match" && (
            <input
              type="text"
              value={r.regex || ""}
              onChange={(e) => update(i, { regex: e.target.value })}
              placeholder="^[A-Z]{3}-[0-9]{3}$"
              className="w-full border border-zinc-300 px-2 py-1 font-mono text-xs"
              data-testid={`regex-input-${r.id}`}
            />
          )}
          {r.type === "length_range" && (
            <div className="flex gap-2">
              <input
                type="number"
                value={r.min ?? 0}
                onChange={(e) => update(i, { min: e.target.value })}
                className="border border-zinc-300 px-2 py-1 font-mono text-xs w-24"
                placeholder="min"
              />
              <input
                type="number"
                value={r.max ?? 0}
                onChange={(e) => update(i, { max: e.target.value })}
                className="border border-zinc-300 px-2 py-1 font-mono text-xs w-24"
                placeholder="max"
              />
            </div>
          )}
        </div>
      ))}
      <div className="flex gap-2">
        <button
          className="brutal-btn text-xs"
          onClick={add}
          data-testid={`add-rule-${column}`}
        >
          <Plus size={12} weight="bold" /> Add rule
        </button>
        <button
          className="brutal-btn brutal-btn-primary text-xs"
          onClick={save}
          disabled={saving}
          data-testid={`save-rules-${column}`}
        >
          <Check size={12} weight="bold" />
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button
          className="brutal-btn text-xs"
          onClick={() => setEditing(false)}
          data-testid={`cancel-rules-${column}`}
        >
          <X size={12} weight="bold" />
          Cancel
        </button>
      </div>
    </div>
  );
}
