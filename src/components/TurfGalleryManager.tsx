import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { API_BASE_URL, apiUrl, BRAND_NAME } from '../lib/turfConfig';
import { clearOwnerAuthAndRedirect, getOwnerAuthHeaders } from '../lib/auth';

interface TurfGalleryManagerProps {
  turfId: string;
  initialImages?: string[] | string | null;
  updatedAt?: string | null;
  onUpdated?: (nextImages: string[], nextUpdatedAt?: string | null) => void;
}

interface GalleryItem {
  key: string;
  kind: 'published' | 'staged';
  /** Original relative/absolute URL stored in DB for published items */
  url?: string;
  /** Preview URL (resolved backend URL or local object URL) */
  previewUrl: string;
  /** File to upload when kind === 'staged' OR when replacing a published image */
  file?: File;
  /** Replacement preview URL if a published item is queued for replacement */
  replacementPreviewUrl?: string;
  replacementFile?: File;
}

const MAX_GALLERY_IMAGES = 10;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

const parseImagesArray = (value?: string[] | string | null): string[] => {
  if (!value) return [];
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      const url = String(item || '').trim();
      if (!url || url.startsWith('blob:') || seen.has(url)) continue;
      seen.add(url);
      result.push(url);
    }
    return result;
  } catch {
    return [];
  }
};

const resolveImageUrl = (url: string, version?: string | null): string => {
  const base =
    url.startsWith('http://') || url.startsWith('https://')
      ? url
      : `${API_BASE_URL}${url.startsWith('/') ? url : `/${url}`}`;
  if (!version) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}v=${encodeURIComponent(String(new Date(version).getTime() || version))}`;
};

const optimizeImageIfNeeded = (file: File): Promise<File> => {
  return new Promise((resolve) => {
    if (file.size <= 1.2 * 1024 * 1024) {
      resolve(file);
      return;
    }

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxWidth = 1920;
      const maxHeight = 1280;
      let { width, height } = img;
      if (width > maxWidth || height > maxHeight) {
        const ratio = Math.min(maxWidth / width, maxHeight / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      const outputType = file.type === 'image/png' ? 'image/jpeg' : file.type || 'image/jpeg';
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const ext = outputType === 'image/webp' ? '.webp' : '.jpg';
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'gallery-image';
          resolve(new File([blob], `${baseName}${ext}`, { type: outputType }));
        },
        outputType,
        0.84
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
};

export default function TurfGalleryManager({
  turfId,
  initialImages,
  updatedAt,
  onUpdated,
}: TurfGalleryManagerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetKeyRef = useRef<string | null>(null);

  const [items, setItems] = useState<GalleryItem[]>([]);
  const [publishedSnapshot, setPublishedSnapshot] = useState<string[]>([]);
  const [isDraggingOverDropzone, setIsDraggingOverDropzone] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const syncPublished = (urls: string[], version?: string | null) => {
    setPublishedSnapshot(urls);
    setItems(
      urls.map((url, idx) => ({
        key: `pub-${idx}-${url}`,
        kind: 'published',
        url,
        previewUrl: resolveImageUrl(url, version),
      }))
    );
  };

  useEffect(() => {
    const parsed = parseImagesArray(initialImages);
    syncPublished(parsed, updatedAt);
    // Fetch fresh gallery state from dedicated endpoint so stale turf payloads don't hide updates
    let cancelled = false;
    const fetchGallery = async () => {
      if (!turfId) return;
      setLoading(true);
      try {
        const res = await fetch(apiUrl(`/api/turfs/${encodeURIComponent(turfId)}/gallery`));
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        const serverImages = parseImagesArray(data.images);
        syncPublished(serverImages, data.updatedAt || updatedAt);
      } catch {
        // Keep initialImages fallback silently
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchGallery();
    return () => {
      cancelled = true;
    };
  }, [turfId]);

  const isDirty = (() => {
    if (items.some((item) => item.kind === 'staged' || item.replacementFile)) return true;
    const currentPublishedUrls = items.map((item) => item.url || '');
    if (currentPublishedUrls.length !== publishedSnapshot.length) return true;
    return currentPublishedUrls.some((url, idx) => url !== publishedSnapshot[idx]);
  })();

  const validateFile = (file: File): string | null => {
    if (!ALLOWED_TYPES.has(file.type)) {
      return `"${file.name}" is not supported. Use JPG, JPEG, PNG, or WebP.`;
    }
    if (file.size > MAX_FILE_BYTES) {
      return `"${file.name}" exceeds the 5 MB limit.`;
    }
    return null;
  };

  const handleAddFiles = (fileList: FileList | File[] | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    setSuccessMsg(null);
    setErrorMsg(null);

    const files = Array.from(fileList);
    const remainingSlots = MAX_GALLERY_IMAGES - items.length;
    if (remainingSlots <= 0) {
      setErrorMsg(`Maximum ${MAX_GALLERY_IMAGES} gallery images allowed. Remove an image to add more.`);
      return;
    }

    const errors: string[] = [];
    const accepted: GalleryItem[] = [];

    for (const file of files) {
      if (accepted.length >= remainingSlots) {
        errors.push(`Only ${MAX_GALLERY_IMAGES} gallery images are allowed in total. Extra files were skipped.`);
        break;
      }
      const err = validateFile(file);
      if (err) {
        errors.push(err);
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      accepted.push({
        key: `staged-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        kind: 'staged',
        previewUrl,
        file,
      });
    }

    if (accepted.length > 0) {
      setItems((prev) => [...prev, ...accepted]);
    }
    if (errors.length > 0) {
      setErrorMsg(errors[0]);
    }
  };

  const handleTriggerReplace = (key: string) => {
    replaceTargetKeyRef.current = key;
    replaceInputRef.current?.click();
  };

  const handleReplaceFile = (file: File | null | undefined) => {
    const targetKey = replaceTargetKeyRef.current;
    replaceTargetKeyRef.current = null;
    if (!file || !targetKey) return;

    setSuccessMsg(null);
    setErrorMsg(null);
    const err = validateFile(file);
    if (err) {
      setErrorMsg(err);
      return;
    }

    const nextPreview = URL.createObjectURL(file);
    setItems((prev) =>
      prev.map((item) => {
        if (item.key !== targetKey) return item;
        if (item.kind === 'staged') {
          URL.revokeObjectURL(item.previewUrl);
          return { ...item, previewUrl: nextPreview, file };
        }
        if (item.replacementPreviewUrl) {
          URL.revokeObjectURL(item.replacementPreviewUrl);
        }
        return { ...item, replacementPreviewUrl: nextPreview, replacementFile: file };
      })
    );
  };

  const handleRemoveItem = (key: string) => {
    setSuccessMsg(null);
    setErrorMsg(null);
    setItems((prev) => {
      const target = prev.find((i) => i.key === key);
      if (target) {
        if (target.kind === 'staged') URL.revokeObjectURL(target.previewUrl);
        if (target.replacementPreviewUrl) URL.revokeObjectURL(target.replacementPreviewUrl);
      }
      return prev.filter((i) => i.key !== key);
    });
  };

  const handleSetPrimary = (key: string) => {
    setSuccessMsg(null);
    setErrorMsg(null);
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx <= 0) return prev;
      const copy = [...prev];
      const [picked] = copy.splice(idx, 1);
      copy.unshift(picked);
      return copy;
    });
  };

  const handleReorderDrop = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(dragIndex, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleSaveAndPublish = async () => {
    if (saving || !isDirty) return;
    setSaving(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    setUploadProgress(5);

    try {
      const authHeaders = getOwnerAuthHeaders();

      // Track mapping from item.key -> final persisted URL
      const finalUrlByKey = new Map<string, string>();
      const workingItems = [...items];

      // 1. Apply any individual replacements on published items
      const replacements = workingItems.filter((i) => i.kind === 'published' && i.replacementFile && i.url);
      // 2. Gather newly staged files
      const stagedItems = workingItems.filter((i) => i.kind === 'staged' && i.file);

      const totalSteps = replacements.length + (stagedItems.length > 0 ? 1 : 0) + 1;
      let completedSteps = 0;
      const bumpProgress = () => {
        completedSteps += 1;
        setUploadProgress(Math.min(95, Math.round((completedSteps / totalSteps) * 90) + 5));
      };

      for (const item of workingItems) {
        if (item.kind === 'published' && item.url) {
          finalUrlByKey.set(item.key, item.url);
        }
      }

      for (const rep of replacements) {
        const optimized = await optimizeImageIfNeeded(rep.replacementFile!);
        const formData = new FormData();
        formData.append('oldImageUrl', rep.url!);
        formData.append('image', optimized);

        const res = await fetch(apiUrl(`/api/turfs/${encodeURIComponent(turfId)}/gallery/replace`), {
          method: 'PUT',
          headers: authHeaders,
          body: formData,
        });
        if (res.status === 401) {
          clearOwnerAuthAndRedirect();
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Failed to replace a gallery image.');
        }
        finalUrlByKey.set(rep.key, data.newImageUrl);
        bumpProgress();
      }

      // If any published items were removed, commit removals BEFORE uploading new ones
      // so the backend's MAX_GALLERY_IMAGES count check succeeds when replacing removed slots.
      const keptPublishedUrls = workingItems
        .filter((i) => i.kind === 'published')
        .map((i) => finalUrlByKey.get(i.key)!)
        .filter(Boolean);

      const preSaveRes = await fetch(apiUrl(`/api/turfs/${encodeURIComponent(turfId)}/gallery`), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ images: keptPublishedUrls }),
      });
      if (preSaveRes.status === 401) {
        clearOwnerAuthAndRedirect();
        return;
      }
      const preSaveData = await preSaveRes.json().catch(() => ({}));
      if (!preSaveRes.ok) {
        throw new Error(preSaveData.error || 'Failed to update existing gallery images.');
      }

      // 2. Upload newly staged images in one batch
      if (stagedItems.length > 0) {
        const formData = new FormData();
        for (const item of stagedItems) {
          const optimized = await optimizeImageIfNeeded(item.file!);
          formData.append('images', optimized);
        }

        const uploadData = await new Promise<{ uploadedUrls: string[]; updatedAt?: string }>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', apiUrl(`/api/turfs/${encodeURIComponent(turfId)}/gallery`));
          Object.entries(authHeaders).forEach(([k, v]) => xhr.setRequestHeader(k, v));

          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable) {
              const basePct = Math.round((completedSteps / totalSteps) * 80);
              const uploadPct = Math.round((ev.loaded / ev.total) * (80 / totalSteps));
              setUploadProgress(Math.min(92, basePct + uploadPct + 5));
            }
          };

          xhr.onload = () => {
            if (xhr.status === 401) {
              clearOwnerAuthAndRedirect();
              reject(new Error('Session expired. Please sign in again.'));
              return;
            }
            try {
              const data = JSON.parse(xhr.responseText || '{}');
              if (xhr.status >= 200 && xhr.status < 300) {
                resolve(data);
              } else {
                reject(new Error(data.error || 'Failed to upload gallery images.'));
              }
            } catch {
              reject(new Error('Unexpected response from server while uploading gallery images.'));
            }
          };

          xhr.onerror = () => {
            reject(new Error('Unable to connect to the server. Please try again shortly.'));
          };

          xhr.send(formData);
        });

        const uploadedUrls = uploadData.uploadedUrls || [];
        stagedItems.forEach((item, idx) => {
          if (uploadedUrls[idx]) {
            finalUrlByKey.set(item.key, uploadedUrls[idx]);
          }
        });
        bumpProgress();
      }

      // 3. Persist final display order (index 0 = primary image)
      const orderedFinalUrls = workingItems
        .map((item) => finalUrlByKey.get(item.key))
        .filter((url): url is string => Boolean(url));

      const finalRes = await fetch(apiUrl(`/api/turfs/${encodeURIComponent(turfId)}/gallery`), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ images: orderedFinalUrls }),
      });
      if (finalRes.status === 401) {
        clearOwnerAuthAndRedirect();
        return;
      }
      const finalData = await finalRes.json().catch(() => ({}));
      if (!finalRes.ok) {
        throw new Error(finalData.error || 'Failed to save gallery order.');
      }

      // Revoke local object URLs
      workingItems.forEach((item) => {
        if (item.kind === 'staged') URL.revokeObjectURL(item.previewUrl);
        if (item.replacementPreviewUrl) URL.revokeObjectURL(item.replacementPreviewUrl);
      });

      const savedImages = parseImagesArray(finalData.images);
      const savedUpdatedAt = finalData.updatedAt || new Date().toISOString();
      syncPublished(savedImages, savedUpdatedAt);
      onUpdated?.(savedImages, savedUpdatedAt);
      setUploadProgress(100);
      setSuccessMsg('Gallery images saved and published successfully.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to publish gallery images.');
    } finally {
      setSaving(false);
      setTimeout(() => setUploadProgress(0), 600);
    }
  };

  return (
    <div className="bg-white/80 backdrop-blur-md rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 p-6 md:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-teal-600">
            Booking Page Carousel
          </span>
          <h2 className="text-2xl font-serif font-bold text-slate-900 mt-1">
            Turf Gallery Images
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Upload and manage the images displayed on your customer turf booking page. Drag to reorder — the first image is shown as the primary photo.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200">
            <ImageIcon className="w-3.5 h-3.5" />
            {items.length} / {MAX_GALLERY_IMAGES} Images
          </span>
        </div>
      </div>

      {successMsg && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-600 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          handleReplaceFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Multi-Image Dropzone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOverDropzone(true);
        }}
        onDragLeave={() => setIsDraggingOverDropzone(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingOverDropzone(false);
          handleAddFiles(e.dataTransfer.files);
        }}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-all ${
          isDraggingOverDropzone
            ? 'border-teal-500 bg-teal-50/70'
            : 'border-slate-200 hover:border-teal-400 bg-slate-50/60'
        }`}
      >
        <div className="w-12 h-12 rounded-2xl bg-teal-100 text-teal-600 flex items-center justify-center mx-auto mb-3">
          <Upload className="w-6 h-6" />
        </div>
        <p className="text-sm font-bold text-slate-700">
          Drag &amp; drop multiple turf photos here, or click to select
        </p>
        <p className="text-xs text-slate-500 mt-1">
          JPG, JPEG, PNG, or WebP • Max 5 MB per image • Up to {MAX_GALLERY_IMAGES} images
        </p>
      </div>

      {/* Gallery Grid with Drag-and-Drop Reorder */}
      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center py-8 text-sm text-slate-500 gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
          Loading gallery images...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-slate-50/70 py-10 px-6 text-center">
          <ImageIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-600">No gallery images uploaded yet</p>
          <p className="text-xs text-slate-400 mt-1">
            Add photos above to display a carousel on the {BRAND_NAME} booking page.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item, idx) => {
            const isPrimary = idx === 0;
            const displaySrc = item.replacementPreviewUrl || item.previewUrl;
            const isQueuedNew = item.kind === 'staged';
            const isQueuedReplace = Boolean(item.replacementFile);
            const isDragged = dragIndex === idx;
            const isDragTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

            return (
              <div
                key={item.key}
                draggable={!saving}
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIndex(idx);
                }}
                onDragLeave={() => setDragOverIndex(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleReorderDrop(idx);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                className={`group rounded-2xl border overflow-hidden bg-white shadow-sm transition-all ${
                  isDragged
                    ? 'opacity-50 scale-[0.98] border-teal-400'
                    : isDragTarget
                    ? 'border-teal-500 ring-2 ring-teal-200'
                    : 'border-slate-200'
                }`}
              >
                <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
                  <img
                    src={displaySrc}
                    alt={`${BRAND_NAME} gallery ${idx + 1}`}
                    className="w-full h-full object-cover object-center"
                  />

                  <div className="absolute top-2 left-2 flex items-center gap-1.5">
                    <span
                      className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-black/55 text-white cursor-grab active:cursor-grabbing backdrop-blur-sm"
                      title="Drag to reorder"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-black/55 text-white text-[11px] font-bold backdrop-blur-sm">
                      #{idx + 1}
                    </span>
                  </div>

                  <div className="absolute top-2 right-2 flex flex-col items-end gap-1">
                    {isPrimary && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-500 text-white text-[11px] font-bold shadow">
                        <Star className="w-3 h-3 fill-white" />
                        Primary
                      </span>
                    )}
                    {isQueuedNew && (
                      <span className="px-2 py-0.5 rounded-lg bg-amber-500 text-white text-[10px] font-bold shadow">
                        Not Published
                      </span>
                    )}
                    {isQueuedReplace && (
                      <span className="px-2 py-0.5 rounded-lg bg-blue-500 text-white text-[10px] font-bold shadow">
                        Replaced
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3 flex items-center justify-between gap-2 bg-white">
                  <button
                    type="button"
                    disabled={isPrimary || saving}
                    onClick={() => handleSetPrimary(item.key)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                      isPrimary
                        ? 'bg-teal-50 text-teal-700 cursor-default'
                        : 'bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-700'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${isPrimary ? 'fill-teal-600' : ''}`} />
                    {isPrimary ? 'Primary' : 'Set Primary'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleTriggerReplace(item.key)}
                      title="Replace image"
                      className="inline-flex items-center justify-center p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-all disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleRemoveItem(item.key)}
                      title="Remove image"
                      className="inline-flex items-center justify-center p-1.5 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-600 transition-all disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {saving && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-semibold text-slate-600">
            <span>Publishing gallery changes...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-500 transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <p className="text-xs text-slate-500">
          {isDirty
            ? 'You have unpublished gallery changes. Click Save & Publish to update the booking page.'
            : 'All gallery changes are published.'}
        </p>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={saving || items.length >= MAX_GALLERY_IMAGES}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold shadow-sm transition-all disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            Add Images
          </button>

          <button
            type="button"
            disabled={!isDirty || saving}
            onClick={handleSaveAndPublish}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-teal-500 hover:bg-teal-600 text-white text-sm font-semibold shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Publishing...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Save &amp; Publish
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
