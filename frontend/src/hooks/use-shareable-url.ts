import { useEffect, useState } from "react";

import {
  decodeEditors,
  EDITORS_HASH_KEY,
  encodeEditors,
  formValuesToParams,
  paramsToFormValues,
} from "@/lib/share-state";

import type {
  BuilderEditors,
  BuilderFormValues,
  EditorKey,
} from "@/types/builder-models";
import type { UseFormReturn } from "react-hook-form";

const WRITE_DELAY_MS = 300;

/**
 * Keeps the URL in sync with the builder so it can be shared: changed form fields
 * go in the query string, editor contents (compressed) in the hash. On load the
 * URL is read back into the form and editors before any write happens.
 */
export const useShareableUrl = (
  form: UseFormReturn<BuilderFormValues>,
  initialValues: BuilderFormValues,
  values: BuilderFormValues,
  editors: BuilderEditors,
  setEditor: (key: EditorKey, value: string) => void,
) => {
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const restore = async () => {
      const params = new URLSearchParams(window.location.search);
      if (params.size > 0) {
        form.reset(paramsToFormValues(params, initialValues));
      }

      const encoded = new URLSearchParams(window.location.hash.slice(1)).get(
        EDITORS_HASH_KEY,
      );
      if (encoded) {
        try {
          const shared = await decodeEditors(encoded);
          if (!cancelled) {
            for (const [key, value] of Object.entries(shared)) {
              setEditor(key as EditorKey, value);
            }
          }
        } catch (error) {
          console.warn("Ignoring unreadable shared editor data", error);
        }
      }

      if (!cancelled) {
        setRestored(true);
      }
    };

    void restore();
    return () => {
      cancelled = true;
    };
  }, [form, initialValues, setEditor]);

  useEffect(() => {
    if (!restored) {
      return;
    }
    let cancelled = false;

    const write = async () => {
      const search = formValuesToParams(values, initialValues).toString();
      const encoded = await encodeEditors(editors);
      if (cancelled) {
        return;
      }
      const hash = encoded ? `#${EDITORS_HASH_KEY}=${encoded}` : "";
      const target = `${window.location.pathname}${search ? `?${search}` : ""}${hash}`;
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (target !== current) {
        window.history.replaceState(null, "", target);
      }
    };

    const timer = setTimeout(() => {
      void write();
    }, WRITE_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [restored, values, editors, initialValues]);
};
