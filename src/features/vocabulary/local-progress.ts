"use client";

import { useSyncExternalStore } from "react";
import { storageKey } from "./theme-script";

export type Theme = "system" | "light" | "dark";
const listeners = new Set<() => void>();

function getTheme(): Theme {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || "{}").theme;
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || !event.key) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme, () => "system");
}

export function useLocalReady() {
  return useSyncExternalStore(() => () => {}, () => true, () => false);
}

export function saveTheme(theme: Theme) {
  let previous = {};
  try { previous = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch {}
  localStorage.setItem(storageKey, JSON.stringify({ ...previous, theme }));
  listeners.forEach((listener) => listener());
}

function getSuggestions() {
  try { return JSON.parse(localStorage.getItem(storageKey) || "{}").studySuggestions === true; }
  catch { return false; }
}

export function useStudySuggestions() {
  return useSyncExternalStore(subscribe, getSuggestions, () => false);
}

export function saveStudySuggestions(studySuggestions: boolean) {
  let previous = {};
  try { previous = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch {}
  localStorage.setItem(storageKey, JSON.stringify({ ...previous, studySuggestions }));
  listeners.forEach((listener) => listener());
}
