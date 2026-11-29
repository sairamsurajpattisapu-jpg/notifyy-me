import { useState } from "react";
import { UserPlus, X } from "lucide-react";
import type {
  FamilyProfileCreatePayload,
  SupportedLanguage,
} from "../types/dawalens";

interface AddProfileModalProps {
  onClose: () => void;
  onCreate: (payload: FamilyProfileCreatePayload) => Promise<void>;
}

export function AddProfileModal({ onClose, onCreate }: AddProfileModalProps) {
  const [fullName, setFullName] = useState("");
  const [relation, setRelation] =
    useState<FamilyProfileCreatePayload["relation"]>("Mother");
  const [age, setAge] = useState<string>("60");
  const [language, setLanguage] = useState<SupportedLanguage>("en");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError("Please enter the family member's name.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onCreate({
        full_name: fullName.trim(),
        relation,
        age: age ? parseInt(age, 10) : undefined,
        preferred_language: language,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-profile-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
    >
      <div className="clinical-card w-full max-w-md p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <UserPlus className="h-5 w-5" />
            </div>
            <h2
              id="add-profile-title"
              className="text-lg font-extrabold text-slate-900"
            >
              Add Family Member
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Full Name
            </span>
            <input
              type="text"
              required
              placeholder="e.g., Meera Sharma"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-medium text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-sm font-semibold text-slate-700">
                Relation
              </span>
              <select
                value={relation}
                onChange={(e) =>
                  setRelation(
                    e.target.value as FamilyProfileCreatePayload["relation"]
                  )
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                <option value="Father">Father</option>
                <option value="Mother">Mother</option>
                <option value="Spouse">Spouse</option>
                <option value="Self">Self</option>
                <option value="Child">Child</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-slate-700">Age</span>
              <input
                type="number"
                min={1}
                max={120}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-medium text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-sm font-semibold text-slate-700">
              Preferred Voice Language
            </span>
            <select
              value={language}
              onChange={(e) =>
                setLanguage(e.target.value as SupportedLanguage)
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="en">English (en-IN)</option>
              <option value="hi">हिन्दी (hi-IN)</option>
              <option value="te">తెలుగు (te-IN)</option>
            </select>
          </label>

          {error && (
            <p className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? "Creating..." : "Create Profile"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
