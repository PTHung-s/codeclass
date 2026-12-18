import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useAuthContext } from "../contexts/AuthContext";
import { buildStateKey } from "../lib/navigationState";

interface UsePersistedStateOptions<T> {
  validate?: (value: unknown) => value is T;
}

function resolveInitial<T>(initialValue: T | (() => T)): T {
  return typeof initialValue === "function" ? (initialValue as () => T)() : initialValue;
}

function readPersistedValue<T>(
  storageKey: string,
  initialValue: T | (() => T),
  validate?: (value: unknown) => value is T,
): T {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (!validate || validate(parsed)) {
        return parsed as T;
      }
    }
  } catch {
    // fall through to initial value
  }
  return resolveInitial(initialValue);
}

function writePersistedValue<T>(storageKey: string, value: T): void {
  try {
    if (value === undefined) {
      sessionStorage.removeItem(storageKey);
    } else {
      sessionStorage.setItem(storageKey, JSON.stringify(value));
    }
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

/**
 * User-scoped sessionStorage state hook.
 * Keeps page filters, search, tabs, sort, pagination, and expanded panels alive
 * across navigation (browser Back, Topbar breadcrumbs, Sidebar switches) without
 * leaking between user accounts or persisting across browser restarts.
 */
export function usePersistedState<T>(
  key: string,
  initialValue: T | (() => T),
  options?: UsePersistedStateOptions<T>,
): [T, Dispatch<SetStateAction<T>>] {
  const { user } = useAuthContext();
  const storageKey = buildStateKey(user?.id, key);
  const validateRef = useRef(options?.validate);
  validateRef.current = options?.validate;
  const initialRef = useRef(initialValue);
  initialRef.current = initialValue;

  const [value, setValue] = useState<T>(() =>
    readPersistedValue(storageKey, initialValue, options?.validate),
  );
  const activeKeyRef = useRef(storageKey);

  useEffect(() => {
    if (activeKeyRef.current !== storageKey) {
      activeKeyRef.current = storageKey;
      setValue(readPersistedValue(storageKey, initialRef.current, validateRef.current));
    }
  }, [storageKey]);

  const setPersistedValue = useCallback<Dispatch<SetStateAction<T>>>((updater) => {
    setValue((prev) => {
      const next = typeof updater === "function" ? (updater as (p: T) => T)(prev) : updater;
      writePersistedValue(activeKeyRef.current, next);
      return next;
    });
  }, []);

  return [value, setPersistedValue];
}
