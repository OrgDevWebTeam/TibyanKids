import { useCallback, useEffect, useRef, useState } from "react";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import {
  type ChildDetails,
  deleteChildPhoto,
  getChildPhoto,
  saveChildPhoto,
} from "@/shared/api/children-api";

// The children's photos on the parent dashboard. The API gives a photo only with the parent's
// token, so each one is fetched and shown from memory: an address only this page knows, gone when
// the parent leaves the dashboard. Only an active child (with the parent's consent) has one, and a
// child the API says has none (`hasPhoto`, #166) is not asked for it.

export type ChildPhotos = {
  /** The address of each child's photo; a child without one is missing. */
  urls: ReadonlyMap<string, string>;
  /** Saves a child's photo, then shows it. */
  save: (childId: string, photo: Blob) => Promise<ApiResult<void>>;
  /** Removes a child's photo; the initial shows instead. */
  remove: (childId: string) => Promise<ApiResult<void>>;
  /** Keeps a new child's photo until their consent is recorded, then saves it. */
  saveWhenActive: (childId: string, photo: Blob) => void;
  /** A photo kept for later could not be saved. */
  failed: boolean;
};

/** The photos the parent may see now, in the order of the children. */
export function activeIds(kids: Pick<ChildDetails, "id" | "status">[]): string[] {
  return kids.filter((kid) => kid.status === "active").map((kid) => kid.id);
}

/** Loads the children's photos. */
export function useChildPhotos(
  kids: Pick<ChildDetails, "id" | "status" | "hasPhoto">[],
): ChildPhotos {
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(new Map());
  const [failed, setFailed] = useState(false);
  const shown = useRef(new Map<string, string>());
  const waiting = useRef(new Map<string, Blob>());
  const mounted = useRef(false);

  const show = useCallback((childId: string, photo: Blob | null) => {
    const old = shown.current.get(childId);
    if (old) URL.revokeObjectURL(old);
    if (photo) shown.current.set(childId, URL.createObjectURL(photo));
    else shown.current.delete(childId);
    setUrls(new Map(shown.current));
  }, []);

  const load = useCallback(
    async (childId: string) => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      const result = await getChildPhoto(session.token, childId);
      if (mounted.current && result.ok) show(childId, result.data);
    },
    [show],
  );

  const save = useCallback(
    async (childId: string, photo: Blob): Promise<ApiResult<void>> => {
      const session = getSession();
      if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
      const result = await saveChildPhoto(session.token, childId, photo);
      // The saved picture, as the API cropped it.
      if (result.ok) await load(childId);
      if (mounted.current) setFailed(false);
      return result;
    },
    [load],
  );

  const remove = useCallback(
    async (childId: string): Promise<ApiResult<void>> => {
      const session = getSession();
      if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
      const result = await deleteChildPhoto(session.token, childId);
      if (result.ok && mounted.current) show(childId, null);
      return result;
    },
    [show],
  );

  useEffect(() => {
    mounted.current = true;
    const photos = shown.current;
    return () => {
      mounted.current = false;
      for (const url of photos.values()) URL.revokeObjectURL(url);
      photos.clear();
    };
  }, []);

  const key = activeIds(kids).join(",");
  const noPhoto = kids
    .filter((kid) => kid.hasPhoto === false)
    .map((kid) => kid.id)
    .join(",");
  useEffect(() => {
    const ids = key ? key.split(",") : [];
    const without = noPhoto.split(",");
    // Consent withdrawn, or the child deleted: the photo goes at once.
    for (const id of shown.current.keys()) if (!ids.includes(id)) show(id, null);
    for (const id of ids) {
      const photo = waiting.current.get(id);
      waiting.current.delete(id);
      if (photo) {
        void save(id, photo).then((result) => {
          if (!result.ok && mounted.current) setFailed(true);
        });
      } else if (!shown.current.has(id) && !without.includes(id)) void load(id);
    }
  }, [key, noPhoto, load, save, show]);

  const saveWhenActive = useCallback((childId: string, photo: Blob) => {
    waiting.current.set(childId, photo);
  }, []);

  return { urls, save, remove, saveWhenActive, failed };
}
