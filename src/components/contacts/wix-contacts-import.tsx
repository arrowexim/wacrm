'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

interface Totals {
  imported: number;
  emailOnly: number;
  updated: number;
  skipped: number;
}

/** "Import from Wix": pulls every contact from the connected Wix site, page by page. */
export function WixContactsImport({ onImported }: { onImported: () => void }) {
  const [sites, setSites] = useState<{ id: string; name: string | null }[] | null>(null);
  const [siteId, setSiteId] = useState('');
  const [dialCode, setDialCode] = useState('91');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    let live = true;
    void fetch('/api/contacts/import-wix')
      .then((r) => (r.ok ? r.json() : { sites: [] }))
      .then((j: { sites: { id: string; name: string | null }[] }) => {
        if (!live) return;
        setSites(j.sites);
        if (j.sites[0]) setSiteId(j.sites[0].id);
      });
    return () => {
      live = false;
    };
  }, []);

  if (!sites || sites.length === 0) return null;

  const run = async () => {
    setRunning(true);
    stop.current = false;
    const sum: Totals = { imported: 0, emailOnly: 0, updated: 0, skipped: 0 };
    setTotals(sum);
    let offset = 0;
    try {
      for (let guard = 0; guard < 500 && !stop.current; guard++) {
        const r = await fetch('/api/contacts/import-wix', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ channelId: siteId, offset, dialCode }),
        });
        const j = (await r.json()) as Totals & { error?: string; total: number; nextOffset: number; done: boolean };
        if (!r.ok) throw new Error(j.error ?? 'Import failed');
        sum.imported += j.imported;
        sum.emailOnly += j.emailOnly;
        sum.updated += j.updated;
        sum.skipped += j.skipped;
        setTotals({ ...sum });
        setProgress({ done: j.nextOffset, total: j.total });
        offset = j.nextOffset;
        if (j.done) break;
      }
      toast.success(`Imported ${sum.imported.toLocaleString()} contacts from Wix`);
      onImported();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setRunning(false);
    }
  };

  const pct = progress && progress.total ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <div className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <Store className="size-4 text-primary" />
        Import from your Wix site
      </div>
      <p className="text-xs text-muted-foreground">
        Brings in every Wix contact with their email. Ones without a phone are tagged &quot;Email only&quot; (no WhatsApp). All get the tag &quot;Wix&quot;;
        contacts already here are not duplicated.
      </p>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {sites.length > 1 && (
          <select value={siteId} onChange={(e) => setSiteId(e.target.value)} disabled={running} className="h-8 rounded-md border bg-background px-2">
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name ?? 'Wix site'}
              </option>
            ))}
          </select>
        )}
        <span className="text-muted-foreground">Numbers without + get +</span>
        <input
          value={dialCode}
          onChange={(e) => setDialCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
          disabled={running}
          inputMode="numeric"
          aria-label="Country code for numbers without +"
          className="h-8 w-12 rounded-md border bg-background px-1.5"
        />
        {running ? (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => (stop.current = true)}>
            Stop
          </Button>
        ) : (
          <Button size="sm" className="ml-auto" onClick={() => void run()}>
            Import from Wix
          </Button>
        )}
      </div>
      {progress && (
        <div className="flex flex-col gap-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {running && <Loader2 className="size-3 animate-spin" />}
            {progress.done.toLocaleString()} of {progress.total.toLocaleString()} read · {totals?.imported.toLocaleString()} added (
            {totals?.emailOnly.toLocaleString()} email only) · {totals?.skipped.toLocaleString()} already here or empty
          </p>
        </div>
      )}
    </div>
  );
}
