'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/src/client/hooks/useToast';
import type { MyProfilePatch, MyProfileSettings, PersonProfile } from '@/src/modules/social/shared/people';
import { pageOf, peopleApi, personQuery } from '@/src/modules/social/shared/people-ui/api';

/** My own page and what I change on it: on the screen at once, back again when it did not work. */
export function useMyPage(profile: PersonProfile, start: MyProfileSettings) {
  const client = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  // The menu shows my name and picture from the session.
  const { update } = useSession();
  const [settings, setSettings] = useState(start);
  const [busy, setBusy] = useState(false);
  const { queryKey } = personQuery(profile.person.username ?? profile.person.id);
  const reload = () => void client.invalidateQueries({ queryKey });

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      return true;
    } catch (problem) {
      toast.error((problem as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = async (patch: MyProfilePatch) => {
    const before = settings;
    setSettings({ ...settings, open: patch.open ?? settings.open, findable: patch.findable ?? settings.findable, privacy: { ...settings.privacy, ...patch.privacy } });
    const worked = await run(async () => {
      setSettings(await peopleApi.save(patch));
      if (patch.name || patch.username) await update({});
      // A new username is a new address.
      if (patch.username) router.replace(pageOf({ ...profile.person, username: patch.username }));
      else await client.invalidateQueries({ queryKey });
    });
    if (!worked) setSettings(before);
    return worked;
  };
  const photo = (blob: Blob | null) => run(async () => {
    await peopleApi.photo(blob);
    await update({});
    await client.invalidateQueries({ queryKey });
  });
  return { settings, busy, save, photo, reload };
}
