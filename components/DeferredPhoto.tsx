'use client';

import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api/fetcher';
import { Icon } from '@/components/Icon';

const pending = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;

function whenVisible(element: Element, show: () => void) {
  if (typeof IntersectionObserver === 'undefined') {
    show();
    return;
  }
  observer ??= new IntersectionObserver((records, watcher) => {
    for (const record of records) {
      if (!record.isIntersecting) continue;
      watcher.unobserve(record.target);
      pending.get(record.target)?.();
      pending.delete(record.target);
    }
  });
  pending.set(element, show);
  observer.observe(element);
  return () => {
    observer?.unobserve(element);
    pending.delete(element);
  };
}

type Preview = { photo_preview_url: string | null };
type Props = { src: string; entryId?: string; className: string; alt: string; unavailableLabel?: string };

// Signed links can expire while a photo is below the fold.
async function previewUrl(src: string, entryId: string, signal: AbortSignal) {
  const url = new URL(src, location.href);
  const expires = url.searchParams.get('expires');
  if (!expires || Number(expires) * 1000 > Date.now() + 5000) return src;
  const { photos } = await apiFetch<{ photos: Preview[] }>(`/api/entries/${entryId}/photos`, { signal });
  const refreshed = photos.find(photo => photo.photo_preview_url?.split('?')[0] === url.pathname);
  if (refreshed) return refreshed.photo_preview_url;
  // Older entries can have a cover without a corresponding photo row.
  if (!photos.length) {
    const { entries } = await apiFetch<{ entries: (Preview & { id: string })[] }>('/api/entries', { signal });
    return entries.find(entry => entry.id === entryId)?.photo_preview_url;
  }
}

export function DeferredPhoto(props: Props) {
  return <Photo key={props.src} {...props} />;
}

function Photo({ src, entryId, className, alt, unavailableLabel }: Props) {
  const frame = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string>();
  const [status, setStatus] = useState<'waiting' | 'loading' | 'ready' | 'failed'>('waiting');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const stop = whenVisible(frame.current!, async () => {
      setStatus('loading');
      const resolved = entryId ? await previewUrl(src, entryId, signal).catch(() => null) : src;
      if (signal.aborted) return;
      if (resolved) setUrl(resolved);
      else setStatus('failed');
    });
    return () => {
      stop?.();
      controller.abort();
    };
  }, [src, entryId]);

  return (
    <span ref={frame} className={`deferred-photo ${className}${status === 'loading' ? ' skeleton' : ''}`} aria-busy={status === 'loading'}>
      {status === 'failed' ? (unavailableLabel ?? <Icon name="image" />) : url && (
        <img src={url} alt={alt} decoding="async" onLoad={() => setStatus('ready')} onError={() => setStatus('failed')} />
      )}
    </span>
  );
}
