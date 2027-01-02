import { useEffect, useEffectEvent, useState } from "react";

import { upgradeSharedLink } from "@/lib/legacy-positions";
import {
  buildHash,
  decodeEditors,
  formValuesToParams,
  paramsToFormValues,
  readHash,
} from "@/lib/share-state";

import type { LinkSize } from "@/lib/share-state";
import type { BuilderEditors, BuilderFormValues } from "@/types/builder-models";

const WRITE_DELAY_MS = 300;

interface SharedPlan {
  values: BuilderFormValues;
  editors: Partial<BuilderEditors>;
  /** What the user should know about the plan. */
  notes: string[];
}

/** The plan in the address, or null if it has none. Throws if the link is damaged. */
const readPlan = async (
  initialValues: BuilderFormValues,
): Promise<SharedPlan | null> => {
  const { search, hash } = window.location;
  const params = new URLSearchParams(search);
  const { encoded, isLeftOut } = readHash(hash);
  if (params.size === 0 && !encoded && !isLeftOut) {
    return null;
  }
  const { values, notes } = paramsToFormValues(params, initialValues);
  if (isLeftOut) {
    notes.push(
      "This plan was too large for the address of the page, so only its settings are here. Load its JSON file to go on.",
    );
  }
  const { editors, depotId } = upgradeSharedLink(
    encoded ? await decodeEditors(encoded) : {},
    params.get("depot_index"),
  );
  return {
    values: { ...values, depot_id: depotId ?? values.depot_id },
    editors,
    notes,
  };
};

type LinkState =
  | "reading"
  /** The address follows the form. */
  | "synced"
  /** The address can't be read, and stays as it is. */
  | "damaged";

/** Syncs the URL with the builder: changed fields in the query, editors (compressed) in the hash. */
export const useShareableUrl = (
  initialValues: BuilderFormValues,
  values: BuilderFormValues,
  editors: BuilderEditors,
  onPlan: (plan: SharedPlan) => void,
) => {
  const [state, setState] = useState<LinkState>("reading");
  const [size, setSize] = useState<LinkSize>("short");
  const openPlan = useEffectEvent(onPlan);

  useEffect(() => {
    let latest = {};

    const restore = async () => {
      const current = {};
      latest = current;
      setState("reading");
      let next: LinkState = "synced";
      try {
        const plan = await readPlan(initialValues);
        if (plan && latest === current) {
          openPlan(plan);
        }
      } catch {
        next = "damaged";
      }
      if (latest === current) {
        setState(next);
      }
    };

    // Opening another link in the same tab may change only the hash, without a reload.
    const onHashChange = () => void restore();
    window.addEventListener("hashchange", onHashChange);
    void restore();
    return () => {
      latest = {};
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [initialValues]);

  useEffect(() => {
    if (state !== "synced") {
      return;
    }
    let cancelled = false;

    const write = async () => {
      const search = formValuesToParams(values, initialValues).toString();
      const { hash, size } = await buildHash(editors);
      if (cancelled) {
        return;
      }
      setSize(size);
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
  }, [state, values, editors, initialValues]);

  return {
    isDamaged: state === "damaged",
    linkSize: size,
    /** Gives up a damaged link: from now on the address follows the form. */
    replaceLink: () => {
      setState((current) => (current === "damaged" ? "synced" : current));
    },
  };
};
