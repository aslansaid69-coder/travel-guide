"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { uploadPlacePhoto } from "@/app/admin/places/actions";
import { shrinkImage } from "@/lib/client/shrink-image";

/** Uploads photos one by one (each ≤ 4 MB) so large selections never exceed the request limit. */
export function PhotoUpload({ placeId, enabled }: { placeId: string; enabled: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [author, setAuthor] = useState("");
  const [pending, start] = useTransition();
  if (!enabled)
    return <p className="admin-muted">Photo upload is off: create a free Blob store in Vercel (Storage → Blob) so BLOB_READ_WRITE_TOKEN is added, then redeploy.</p>;
  return (
    <div className="admin-form">
      <label>
        Photographer / credit <small>shown under the photo</small>
        <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={300} placeholder="Almaty, with love" />
      </label>
      <label>
        Add photos <small>JPG, PNG or WebP, large photos are resized automatically. Only photos you own or may publish.</small>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={pending}
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            start(async () => {
              let done = 0;
              for (const file of files) {
                setStatus(`Uploading ${done + 1} of ${files.length}…`);
                const fd = new FormData();
                fd.set("id", placeId);
                fd.set("author", author);
                fd.set("file", await shrinkImage(file));
                const r = await uploadPlacePhoto(fd);
                if (!r.ok) return setStatus(`${file.name}: ${r.error}`);
                done++;
              }
              setStatus(`${done} photo${done === 1 ? "" : "s"} added.`);
              router.refresh();
            });
          }}
        />
      </label>
      {status && <p role="status" className="admin-muted">{status}</p>}
    </div>
  );
}
