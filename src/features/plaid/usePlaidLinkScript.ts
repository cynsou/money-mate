import { useCallback, useEffect, useRef, useState } from "react";

const PLAID_SCRIPT_URL = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";

export interface PlaidLinkSuccessMetadata {
  institution?: {
    name?: string;
    institution_id?: string;
  } | null;
}

export interface PlaidLinkError {
  error_type?: string;
  error_code?: string;
  error_message?: string;
  display_message?: string | null;
}

export type PlaidLinkOnSuccess = (
  publicToken: string,
  metadata: PlaidLinkSuccessMetadata,
) => void | Promise<void>;

export type PlaidLinkOnExit = (err: PlaidLinkError | null) => void;

interface PlaidHandler {
  open: () => void;
  exit: (opts?: { force?: boolean }) => void;
  destroy?: () => void;
}

interface PlaidGlobal {
  create: (config: {
    token: string;
    onSuccess: (publicToken: string, metadata: PlaidLinkSuccessMetadata) => void;
    onExit: (err: PlaidLinkError | null) => void;
  }) => PlaidHandler;
}

function getPlaidGlobal(): PlaidGlobal | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, unknown>;
  return w["Plaid"] as PlaidGlobal | undefined;
}

let scriptPromise: Promise<boolean> | null = null;

function ensurePlaidScriptLoaded(): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(false);
  }
  if (getPlaidGlobal()) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${PLAID_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(getPlaidGlobal())), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = PLAID_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(Boolean(getPlaidGlobal()));
    script.onerror = () => {
      scriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/**
 * Lightweight React 19 compatible Plaid Link v2 hook with zero external peer-dependency conflicts.
 */
export function usePlaidLink(options: {
  token: string | null;
  onSuccess: PlaidLinkOnSuccess;
  onExit: PlaidLinkOnExit;
}): { open: () => void; ready: boolean } {
  const { token, onSuccess, onExit } = options;
  const [ready, setReady] = useState(false);
  const handlerRef = useRef<PlaidHandler | null>(null);
  const onSuccessRef = useRef(onSuccess);
  const onExitRef = useRef(onExit);

  onSuccessRef.current = onSuccess;
  onExitRef.current = onExit;

  useEffect(() => {
    if (!token) {
      setReady(false);
      handlerRef.current?.destroy?.();
      handlerRef.current = null;
      return;
    }

    let cancelled = false;

    void ensurePlaidScriptLoaded().then((loaded) => {
      if (cancelled) return;
      const plaid = getPlaidGlobal();
      if (!loaded || !plaid) {
        setReady(false);
        return;
      }

      handlerRef.current?.destroy?.();
      handlerRef.current = plaid.create({
        token,
        onSuccess: (publicToken, metadata) => {
          void onSuccessRef.current(publicToken, metadata);
        },
        onExit: (err) => {
          onExitRef.current(err);
        },
      });
      setReady(true);
    });

    return () => {
      cancelled = true;
      handlerRef.current?.destroy?.();
      handlerRef.current = null;
    };
  }, [token]);

  const open = useCallback(() => {
    handlerRef.current?.open();
  }, []);

  return { open, ready };
}
