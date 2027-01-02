import { useEffect, useState } from "react";

import { upgradeSharedLink } from "@/lib/legacy-positions";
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

/** Syncs the URL with the builder: changed fields in the query, editors (compressed) in the hash. */
export const useShareableUrl = (
  form: UseFormReturn<BuilderFormValues>,
  initialValues: BuilderFormValues,
  values: BuilderFormValues,
  editors: BuilderEditors,
  setEditor: (key: EditorKey, value: string) => void,
  onNotes: (notes: string[]) => void,
) => {
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const restore = async () => {
      const params = new URLSearchParams(window.location.search);
      if (params.size > 0) {
        const shared = paramsToFormValues(params, initialValues);
        form.reset(shared.values);
        onNotes(shared.notes);
      }

      const encoded = new URLSearchParams(window.location.hash.slice(1)).get(
        EDITORS_HASH_KEY,
      );
      if (encoded) {
        try {
          const shared = upgradeSharedLink(
            await decodeEditors(encoded),
            params.get("depot_index"),
          );
          if (!cancelled) {
            for (const [key, value] of Object.entries(shared.editors)) {
              setEditor(key as EditorKey, value);
            }
            if (shared.depotId !== null) {
              form.setValue("depot_id", shared.depotId);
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
  }, [form, initialValues, setEditor, onNotes]);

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
