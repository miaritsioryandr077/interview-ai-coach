import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { User } from '../context/AuthContext';
import { fetchApi } from '../lib/api';
import { CoachLoader } from '../components/CoachLoader';

interface ProfileForm {
  first_name: string;
  last_name: string;
  education_level: string;
  field: string;
  objective: string;
  preferred_language: string;
}

type Option = { value: string; label: string };

const EDUCATION_LEVELS: Option[] = [
  { value: 'lycee', label: 'Lycée (Bac)' },
  { value: 'licence', label: 'Licence (Bac+3)' },
  { value: 'master', label: 'Master (Bac+5)' },
  { value: 'doctorat', label: 'Doctorat' },
  { value: 'autre', label: 'Autre' },
];

const OBJECTIVES: Option[] = [
  { value: 'stage', label: 'Obtenir un stage' },
  { value: 'emploi', label: 'Trouver un emploi' },
  { value: 'concours', label: 'Préparer un concours' },
  { value: 'soutenance', label: 'Préparer une soutenance' },
  { value: 'autre', label: 'Autre' },
];

const LANGUAGES: Option[] = [
  { value: 'fr', label: '🇫🇷 Français' },
  { value: 'en', label: '🇬🇧 English' },
];

const toForm = (user: User | null | undefined): ProfileForm => ({
  first_name: user?.first_name ?? '',
  last_name: user?.last_name ?? '',
  education_level: user?.education_level ?? '',
  field: user?.field ?? '',
  objective: user?.objective ?? '',
  preferred_language: user?.preferred_language ?? '',
});

const inputClass =
  'w-full rounded-xl border border-app-border bg-app-surface-2 px-4 py-2.5 text-sm text-app-text placeholder:text-app-subtle transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30';

const Section: React.FC<{ title: string; hint: string; children: React.ReactNode }> = ({
  title, hint, children,
}) => (
  <section className="grid gap-4 border-b border-app-border-subtle p-6 last:border-b-0 md:grid-cols-[180px_1fr] md:gap-8 sm:p-8">
    <div>
      <h2 className="text-base font-bold text-app-text">{title}</h2>
      <p className="mt-1 text-xs leading-relaxed text-app-subtle">{hint}</p>
    </div>
    <div className="min-w-0 space-y-5">{children}</div>
  </section>
);

const TextField: React.FC<
  { label: string } & React.InputHTMLAttributes<HTMLInputElement>
> = ({ label, ...props }) => (
  <label className="block space-y-1.5">
    <span className="text-sm font-medium text-app-text-2">{label}</span>
    <input type="text" className={inputClass} {...props} />
  </label>
);

/** Choix en pastilles ; un second clic désélectionne (champ optionnel). */
const Chips: React.FC<{
  label: string;
  options: Option[];
  value: string;
  onSelect: (value: string) => void;
}> = ({ label, options, value, onSelect }) => (
  <div role="group" aria-label={label}>
    <p className="mb-2 text-sm font-medium text-app-text-2">{label}</p>
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button key={option.value} type="button" aria-pressed={selected}
            onClick={() => onSelect(selected ? '' : option.value)}
            className={`rounded-full border px-4 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
              selected
                ? 'border-brand-500 bg-brand-500/15 font-semibold text-brand-700 dark:text-brand-300'
                : 'border-app-border text-app-muted hover:bg-app-hover hover:text-app-text'
            }`}>
            {option.label}
          </button>
        );
      })}
    </div>
  </div>
);

export const Profile: React.FC = () => {
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState<ProfileForm>(() => toForm(user));
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (user) setForm(toForm(user));
  }, [user]);

  const saved = toForm(user);
  const keys = Object.keys(form) as (keyof ProfileForm)[];
  const isDirty = keys.some((key) => form[key] !== saved[key]);
  const filled = keys.filter((key) => form[key].trim() !== '').length;
  const percent = Math.round((filled / keys.length) * 100);

  const setField = (name: keyof ProfileForm, value: string) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setSuccessMsg('');
    setErrorMsg('');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setField(e.target.name as keyof ProfileForm, e.target.value);

  const handleReset = () => {
    setForm(saved);
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSuccessMsg('');
    setErrorMsg('');

    const payload: Record<string, string | null> = {};
    keys.forEach((key) => {
      payload[key] = form[key] !== '' ? form[key] : null;
    });

    try {
      const updated = await fetchApi<User>('/users/me', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      updateUser(updated);
      setSuccessMsg('Profil enregistré');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Une erreur est survenue.');
    } finally {
      setSaving(false);
    }
  };

  const initial = (user?.first_name?.[0] ?? user?.email?.[0] ?? '?').toUpperCase();
  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    : null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <button type="button" onClick={() => navigate('/dashboard')}
        className="mb-6 inline-flex items-center gap-2 text-sm text-app-muted transition hover:text-app-text">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Tableau de bord
      </button>

      <header className="mb-6 flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
        {/* Anneau de complétion du profil */}
        <div className="shrink-0 rounded-full p-1"
          style={{ background: `conic-gradient(#00a6ff ${percent}%, rgba(148,163,184,.25) 0)` }}>
          <div className="rounded-full bg-app-surface p-1">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-500/15 text-3xl font-extrabold text-brand-700 dark:text-brand-300">
              {initial}
            </div>
          </div>
        </div>
        <div className="min-w-0 max-w-full">
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-app-text sm:text-3xl">
            {user?.full_name || 'Mon profil'}
          </h1>
          <p className="break-all text-sm text-app-muted">{user?.email}</p>
          <p className="mt-1 text-xs text-app-subtle">
            Profil complété à {percent} %{memberSince && `, membre depuis ${memberSince}`}
          </p>
        </div>
      </header>

      <form onSubmit={handleSubmit}>
        <div className="glass-card rounded-3xl border border-app-border">
          <Section title="Identité" hint="Le nom affiché dans votre espace.">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Prénom" name="first_name" value={form.first_name}
                onChange={handleChange} placeholder="ex : Marie" autoComplete="given-name" />
              <TextField label="Nom" name="last_name" value={form.last_name}
                onChange={handleChange} placeholder="ex : Dupont" autoComplete="family-name" />
            </div>
          </Section>

          <Section title="Parcours" hint="Votre niveau et votre filière.">
            <Chips label="Niveau d'études" options={EDUCATION_LEVELS}
              value={form.education_level} onSelect={(v) => setField('education_level', v)} />
            <TextField label="Domaine / Filière" name="field" value={form.field}
              onChange={handleChange} placeholder="ex : Informatique, Finance, Droit…" />
          </Section>

          <Section title="Entretien" hint="Ce que vous préparez, et dans quelle langue.">
            <Chips label="Objectif" options={OBJECTIVES}
              value={form.objective} onSelect={(v) => setField('objective', v)} />
            <Chips label="Langue préférée" options={LANGUAGES}
              value={form.preferred_language} onSelect={(v) => setField('preferred_language', v)} />
          </Section>
        </div>

        {/* Barre d'enregistrement toujours visible */}
        <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-app-border bg-app-surface p-3 shadow-lg">
          <div aria-live="polite" className="min-w-0 px-2 text-sm">
            {errorMsg ? (
              <span className="flex items-center gap-2 text-red-600 dark:text-red-400">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {errorMsg}
              </span>
            ) : successMsg ? (
              <span className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> {successMsg}
              </span>
            ) : (
              <span className="text-app-subtle">
                {isDirty ? 'Modifications non enregistrées' : 'Aucune modification'}
              </span>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {isDirty && (
              <button type="button" onClick={handleReset} disabled={saving}
                className="rounded-xl px-4 py-2.5 text-sm font-medium text-app-muted hover:bg-app-hover hover:text-app-text">
                Annuler
              </button>
            )}
            <button id="save-profile-btn" type="submit" disabled={saving || !isDirty}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? (
                <CoachLoader size={14} label="Enregistrement…" />
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" /> Enregistrer
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};