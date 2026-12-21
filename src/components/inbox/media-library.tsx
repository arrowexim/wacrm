"use client";

// Saved photos, videos and files (price lists, catalogues, brochures) the
// team sends again and again, like WATI's media library. Pick one to
// attach it to the reply.

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, ImageIcon, Loader2, Trash2, Upload, Video } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { deleteAccountMedia, MEDIA_MAX_BYTES_BY_KIND, uploadAccountMedia } from "@/lib/storage/upload-media";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type LibraryKind = "image" | "video" | "document";
export interface LibraryItem { id: string; kind: LibraryKind; url: string; path: string | null; name: string }

const BUCKET = "chat-media";
const kindOf = (f: File): LibraryKind => (f.type.startsWith("image/") ? "image" : f.type.startsWith("video/") ? "video" : "document");

export function MediaLibrary({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (v: boolean) => void; onPick: (item: LibraryItem) => void }) {
  const { user, accountId } = useAuth();
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"all" | LibraryKind>("all");
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data, error } = await createClient().from("media_library").select("id, kind, url, path, name").order("created_at", { ascending: false }).limit(300);
    if (error) {
      setItems([]);
      if (/media_library/.test(error.message)) toast.error("Saved media needs migration 122.");
      return;
    }
    setItems((data ?? []) as LibraryItem[]);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load when opened
    if (open) void load();
  }, [open, load]);

  async function upload(files: FileList | null) {
    if (!files?.length || !accountId) return;
    setBusy(true);
    for (const file of Array.from(files).slice(0, 10)) {
      const kind = kindOf(file);
      if (file.size > MEDIA_MAX_BYTES_BY_KIND[kind]) {
        toast.error(`${file.name} is too large for WhatsApp.`);
        continue;
      }
      try {
        const { publicUrl, path } = await uploadAccountMedia(BUCKET, file);
        const { error } = await createClient().from("media_library").insert({ account_id: accountId, kind, url: publicUrl, path, name: file.name.slice(0, 200), created_by: user?.id ?? null });
        if (error) {
          void deleteAccountMedia(BUCKET, path).catch(() => {});
          toast.error("Could not save it to the library.");
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Upload failed.");
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    await load();
  }

  async function remove(it: LibraryItem) {
    const { error } = await createClient().from("media_library").delete().eq("id", it.id);
    if (error) return toast.error("Could not delete it.");
    if (it.path) void deleteAccountMedia(BUCKET, it.path).catch(() => {});
    await load();
  }

  const shown = (items ?? []).filter((i) => tab === "all" || i.kind === tab);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-hidden p-0">
        <DialogHeader className="border-b p-4">
          <DialogTitle>Saved media</DialogTitle>
          <DialogDescription>Photos, videos and files your team sends often: price lists, catalogues, brochures. Tap one to attach it.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          {(["all", "image", "video", "document"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k} className={`rounded-full px-3 py-1 text-sm ${tab === k ? "bg-foreground text-background" : "hover:bg-muted"}`}>
              {k === "all" ? "All" : k === "image" ? "Photos" : k === "video" ? "Videos" : "Files"}
            </button>
          ))}
          <span className="flex-1" />
          <input ref={input} type="file" multiple className="hidden" accept="image/jpeg,image/png,video/mp4,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt" onChange={(e) => void upload(e.target.files)} />
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}Add files
          </button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-3">
          {!items ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : shown.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Nothing saved yet. Add your price list, catalogue PDF or product photos once, and send them in two taps from any chat.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {shown.map((it) => (
                <div key={it.id} className="group relative overflow-hidden rounded-xl border">
                  <button type="button" onClick={() => { onPick(it); onOpenChange(false); }} className="block w-full text-left">
                    <div className="grid aspect-square place-items-center bg-muted">
                      {it.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element -- saved photo
                        <img src={it.url} alt="" className="h-full w-full object-cover" />
                      ) : it.kind === "video" ? <Video className="h-8 w-8 text-muted-foreground" /> : <FileText className="h-8 w-8 text-muted-foreground" />}
                    </div>
                    <div className="flex items-center gap-1 truncate px-2 py-1.5 text-xs">
                      {it.kind === "image" ? <ImageIcon className="h-3 w-3 flex-none" /> : it.kind === "video" ? <Video className="h-3 w-3 flex-none" /> : <FileText className="h-3 w-3 flex-none" />}
                      <span className="truncate">{it.name}</span>
                    </div>
                  </button>
                  <button type="button" onClick={() => void remove(it)} aria-label={`Delete ${it.name}`} className="absolute right-1 top-1 rounded-lg bg-white/90 p-1 opacity-0 shadow transition group-hover:opacity-100 focus:opacity-100"><Trash2 className="h-3.5 w-3.5 text-red-600" /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
