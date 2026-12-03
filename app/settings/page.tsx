"use client";

import { sourceLabels } from "@/src/features/research/contracts";

import { useRef, useState } from "react";
import { CATEGORY_INFO, DIFFICULTIES, DIFFICULTY_INFO, DISCOVERY_CATEGORIES, STYLES, STYLE_INFO, type VocabSettings } from "@/src/features/vocabulary/catalog";
import type { PracticeStats } from "@/src/features/practice/contracts";
import type { Account } from "@/src/features/vocabulary/account-types";
import { saveStudySuggestions, saveTheme, useLocalReady, useStudySuggestions, useTheme, type Theme } from "@/src/features/vocabulary/local-progress";
import { ReadError, refreshVocabulary, requestJson, useRead } from "@/src/components/api";
import { useRouter } from "next/navigation";

function Preferences<T extends string>({ label, options, selected, display, toggle, disabled }: {
  label: string; options: readonly T[]; selected: T[]; display: (item: T) => string; toggle: (item: T, enabled: boolean) => void; disabled: boolean;
}) {
  return <fieldset disabled={disabled}><legend>{label}</legend><div className="preferences">
    {options.map((item) => <label className="checkbox" key={item}>
      <input type="checkbox" checked={selected.includes(item)} onChange={(event) => toggle(item, event.target.checked)} />{display(item)}
    </label>)}
  </div></fieldset>;
}

export default function SettingsPage() {
  const router = useRouter();
  const theme = useTheme();
  const suggestions = useStudySuggestions();
  const ready = useLocalReady();
  const account = useRead<Account>("/api/account");
  const stats = useRead<PracticeStats>(account.data ? "/api/practice?stats=1" : null);
  const [goalInput, setGoalInput] = useState<string>();
  const [pendingSettings, setPendingSettings] = useState<VocabSettings>();
  const settings = pendingSettings ?? account.data?.settings;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [resetSettings, setResetSettings] = useState(false);
  const reset = useRef<HTMLDialogElement>(null);

  async function save(url: string, method: string, payload: unknown, success: string) {
    setBusy(true);
    try {
      await requestJson(url, method, payload);
      refreshVocabulary();
      setMessage(success);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t save settings.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function toggle<K extends keyof VocabSettings>(key: K, value: VocabSettings[K][number], enabled: boolean) {
    if (!account.data || busy) return;
    const previous: readonly string[] = account.data.settings[key];
    const next = enabled ? [...new Set([...previous, value])] : previous.filter((item) => item !== value);
    setPendingSettings({ ...account.data.settings, [key]: next });
    setBusy(true);
    try {
      const { settings } = await requestJson<{ settings: VocabSettings }>("/api/account", "PATCH", { key, value, enabled });
      account.setData({ ...account.data, settings });
      setMessage("Discovery preferences saved.");
      refreshVocabulary();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t save settings.");
    } finally {
      setPendingSettings(undefined);
      setBusy(false);
    }
  }

  return <div className="reading">
    <h1>Settings</h1>
    <section className="setting-section"><h2>Appearance</h2>
      <label className="standalone-field">Theme<select disabled={!ready} value={theme}
        onChange={(event) => {
          try {
            saveTheme(event.target.value as Theme);
            setMessage("Theme saved on this browser.");
          } catch {
            setMessage("Couldn’t save the theme in this browser.");
          }
        }}>
        <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
      </select></label>
    </section>
    {account.error ? <ReadError error={account.error} reload={account.reload} /> : settings && <>
      <section id="discovery" className="setting-section"><h2>Discovery preferences</h2>
        <p>Discovery needs at least one enabled category, difficulty level and style.</p>
        <Preferences label="Categories" options={DISCOVERY_CATEGORIES} selected={settings.enabled} disabled={busy}
          display={(item) => CATEGORY_INFO[item].label + (CATEGORY_INFO[item].sensitive ? " (opt-in)" : "")} toggle={(item, enabled) => toggle("enabled", item, enabled)} />
        <Preferences label="Difficulty levels" options={DIFFICULTIES} selected={settings.difficulties} disabled={busy}
          display={(item) => DIFFICULTY_INFO[item].label} toggle={(item, enabled) => toggle("difficulties", item, enabled)} />
        <Preferences label="Styles" options={STYLES} selected={settings.styles} disabled={busy}
          display={(item) => STYLE_INFO[item].label} toggle={(item, enabled) => toggle("styles", item, enabled)} />
      </section>
      <section className="setting-section"><h2>Sources</h2>
        <p>{account.data?.defaults?.sources.map((source) => sourceLabels[source]).join(", ") || "No lexical sources are configured."}</p>
        {!!account.data?.defaults?.datasetLinks?.length && <ul className="source-list">
          {account.data.defaults.datasetLinks.map(({ label, href }) =>
            <li key={href}><a href={href} target="_blank" rel="noreferrer">{label}</a></li>)}
        </ul>}
      </section>
      {stats.data && <section className="setting-section"><h2>Learning</h2>
        <label className="checkbox"><input type="checkbox" checked={suggestions} onChange={(event) => {
          try {
            saveStudySuggestions(event.target.checked);
            setMessage("Study suggestions preference saved on this browser.");
          } catch {
            setMessage("Couldn’t save this browser’s preference.");
          }
        }} />Show study suggestions</label>
        <form onSubmit={(event) => {
          event.preventDefault();
          void save("/api/account", "PATCH", { key: "dailyGoal", value: Number(goalInput ?? stats.data?.goal) }, "Daily goal saved.");
        }}>
          <label className="standalone-field">Daily word goal
            <input type="number" min={1} max={50} required value={goalInput ?? stats.data.goal}
              onChange={(event) => setGoalInput(event.target.value)} />
          </label>
          <button className="button discover-button" type="submit" disabled={busy}>Save goal</button>
        </form>
      </section>}
      <section className="setting-section"><h2>Data</h2>
        <div className="word-actions">
          <button className="button danger" disabled={busy} onClick={() => {
            setConfirmation("");
            setResetSettings(false);
            reset.current?.showModal();
          }}>Clear vocabulary history</button>
          {!account.data?.local && <button className="button" disabled={busy} onClick={async () => {
            if (await save("/api/session", "DELETE", {}, "Signed out.")) router.replace("/sign-in");
          }}>Sign out</button>}
        </div>
        <dialog ref={reset} aria-labelledby="reset-title">
          <h2 id="reset-title">Clear vocabulary history?</h2>
          <p>This deletes your collected and removed words, bookmarks, learned status, review schedules, practice results and research history. Type CLEAR to confirm.</p>
          <label className="standalone-field">Confirmation<input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>
          <label className="checkbox"><input type="checkbox" checked={resetSettings} onChange={(event) => setResetSettings(event.target.checked)} />Reset discovery preferences</label>
          <div className="word-actions">
            <button className="button" disabled={busy} onClick={() => reset.current?.close()}>Cancel</button>
            <button className="button danger" disabled={busy || confirmation !== "CLEAR"} onClick={async () => {
              if (await save("/api/account", "DELETE", { confirmation, resetSettings }, "Vocabulary history cleared.")) reset.current?.close();
            }}>Clear history</button>
          </div>
          {message && <p className="metadata" role="status">{message}</p>}
        </dialog>
      </section>
    </>}
    <p className="metadata" role="status">{message}</p>
  </div>;
}
