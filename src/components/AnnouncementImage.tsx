import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

const maxCachedCharacters = 6 * 1024 * 1024;
const maxCachedEntries = 64;

export function createAnnouncementImageCache() {
  const cached = new Map<string, string | null>();
  const pending = new Map<string, Promise<string | null>>();
  let characters = 0;

  return async (buildingId: string, id: string, version: string) => {
    const key = JSON.stringify([buildingId, id, version]);
    if (cached.has(key)) {
      const image = cached.get(key) ?? null;
      cached.delete(key);
      cached.set(key, image);
      return image;
    }
    const existing = pending.get(key);
    if (existing) return existing;
    const request = (async () => {
      let query = supabase.from('announcements').select('image_url')
        .eq('building_id', buildingId).eq('id', id);
      if (version.startsWith('image:')) query = query.eq('image_version', version.slice(6));
      const { data, error } = await query.maybeSingle();
      if (error) throw error;
      const image = typeof data?.image_url === 'string' ? data.image_url : null;
      const size = image?.length ?? 0;
      if (size <= maxCachedCharacters) {
        cached.set(key, image);
        characters += size;
        while (characters > maxCachedCharacters || cached.size > maxCachedEntries) {
          const oldest = cached.keys().next().value!;
          characters -= cached.get(oldest)?.length ?? 0;
          cached.delete(oldest);
        }
      }
      return image;
    })();
    pending.set(key, request);
    try {
      return await request;
    } finally {
      pending.delete(key);
    }
  };
}

export function AnnouncementImage({ cache, buildingId, id, title, version }: {
  cache: ReturnType<typeof createAnnouncementImageCache>;
  buildingId: string;
  id: string;
  title: string;
  version: string;
}) {
  const location = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ version: string; url: string | null }>();
  const [retry, setRetry] = useState(0);
  const [failedVersion, setFailedVersion] = useState<string>();
  useEffect(() => {
    let active = true;
    const load = () => {
      void cache(buildingId, id, version).then(
        url => { if (active) setResult({ version, url }); },
        () => { if (active) setFailedVersion(version); },
      );
    };
    const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer?.disconnect();
      load();
    }, { rootMargin: '240px' });
    if (observer && location.current) observer.observe(location.current);
    else load();
    return () => { active = false; observer?.disconnect(); };
  }, [cache, buildingId, id, version, retry]);

  const url = result?.version === version ? result.url : null;
  return <div ref={location} style={{ minHeight: result?.version === version ? undefined : 1 }}>
    {url && <a href={url} target="_blank" rel="noreferrer" className="block mt-3" aria-label={`عرض صورة الإعلان: ${title}`}>
      <img src={url} alt={`صورة الإعلان: ${title}`} loading="lazy" className="w-full max-w-lg mx-auto h-auto rounded-2xl border border-slate-200 shadow-sm object-contain" />
    </a>}
    {failedVersion === version && <button type="button" className="mt-2 text-sm font-bold text-teal-700"
      onClick={() => { setFailedVersion(undefined); setRetry(value => value + 1); }}>إعادة تحميل صورة الإعلان</button>}
  </div>;
}
