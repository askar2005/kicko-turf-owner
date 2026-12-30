import React, { useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Upload,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { API_BASE_URL, apiUrl, BRAND_NAME } from '../lib/turfConfig';
import { clearOwnerAuthAndRedirect, getOwnerAuthHeaders } from '../lib/auth';

interface HomepageAppearanceSectionProps {
  turfId: string;
  publishedUrl: string | null;
  updatedAt?: string | null;
  onUpdated: (nextUrl: string | null, nextUpdatedAt?: string | null) => void;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

const resolveImageUrl = (url?: string | null, version?: string | null): string | null => {
  if (!url) return null;
  const base = url.startsWith('http://') || url.startsWith('https://')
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
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const targetWidth = Math.round(img.width * scale);
      const targetHeight = Math.round(img.height * scale);

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      const targetMime = file.type === 'image/png' ? 'image/webp' : file.type;
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const ext = targetMime === 'image/webp' ? 'webp' : targetMime === 'image/png' ? 'png' : 'jpg';
          const optimized = new File([blob], `hero-optimized.${ext}`, { type: targetMime });
          resolve(optimized);
        },
        targetMime,
        0.86
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
};

export default function HomepageAppearanceSection({
  turfId,
  publishedUrl,
  updatedAt,
  onUpdated,
}: HomepageAppearanceSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const resolvedPublishedUrl = resolveImageUrl(publishedUrl, updatedAt);
  const activePreviewUrl = stagedPreviewUrl || resolvedPublishedUrl;
  const hasImage = Boolean(activePreviewUrl);

  const handleSelectFile = async (file: File | undefined | null) => {
    if (!file) return;
    setMessage(null);

    if (!ALLOWED_TYPES.has(file.type.toLowerCase())) {
      setMessage({
        type: 'error',
        text: 'Unsupported format. Please upload a JPG, JPEG, PNG, or WebP image.',
      });
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setMessage({
        type: 'error',
        text: 'Image size must be 5 MB or less.',
      });
      return;
    }

    const optimized = await optimizeImageIfNeeded(file);
    if (optimized.size > MAX_FILE_BYTES) {
      setMessage({
        type: 'error',
        text: 'Image size must be 5 MB or less.',
      });
      return;
    }

    if (stagedPreviewUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
    }
    setStagedFile(optimized);
    setStagedPreviewUrl(URL.createObjectURL(optimized));
  };

  const handleSaveAndPublish = async () => {
    if (!stagedFile || uploading || removing) return;
    setMessage(null);
    setUploading(true);
    setUploadProgress(0);

    try {
      const formData = new FormData();
      formData.append('image', stagedFile);

      const authHeaders = getOwnerAuthHeaders();

      const result = await new Promise<{
        heroBackgroundImageUrl: string;
        heroBackgroundUpdatedAt?: string;
        message?: string;
      }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', apiUrl(`/api/turfs/${encodeURIComponent(turfId)}/hero-background`));

        if (authHeaders.Authorization) {
          xhr.setRequestHeader('Authorization', authHeaders.Authorization);
        }

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const pct = Math.round((event.loaded / event.total) * 100);
            setUploadProgress(pct);
          }
        };

        xhr.onload = () => {
          if (xhr.status === 401 || xhr.status === 403) {
            clearOwnerAuthAndRedirect();
            reject(new Error('Unauthorized'));
            return;
          }

          let parsed: any = {};
          try {
            parsed = JSON.parse(xhr.responseText || '{}');
          } catch {
            parsed = {};
          }

          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(parsed);
          } else {
            reject(new Error(parsed.error || 'Unable to upload the image. Please try again.'));
          }
        };

        xhr.onerror = () => {
          reject(new Error('Unable to upload the image. Please try again.'));
        };

        xhr.send(formData);
      });

      if (stagedPreviewUrl) {
        URL.revokeObjectURL(stagedPreviewUrl);
      }
      setStagedFile(null);
      setStagedPreviewUrl(null);
      onUpdated(result.heroBackgroundImageUrl, result.heroBackgroundUpdatedAt || new Date().toISOString());
      setMessage({
        type: 'success',
        text: 'Homepage background updated successfully.',
      });
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.message || 'Unable to upload the image. Please try again.',
      });
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleRemoveImage = async () => {
    if (uploading || removing || (!publishedUrl && !stagedPreviewUrl)) return;

    if (stagedPreviewUrl && !publishedUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
      setStagedPreviewUrl(null);
      setStagedFile(null);
      setMessage(null);
      return;
    }

    const confirmed = window.confirm(
      'Remove the homepage background image? Your website will return to its default background.'
    );
    if (!confirmed) return;

    setMessage(null);
    setRemoving(true);

    try {
      const res = await fetch(apiUrl(`/api/turfs/${encodeURIComponent(turfId)}/hero-background`), {
        method: 'DELETE',
        headers: getOwnerAuthHeaders(),
      });

      if (res.status === 401 || res.status === 403) {
        clearOwnerAuthAndRedirect();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to remove homepage background.');
      }

      if (stagedPreviewUrl) {
        URL.revokeObjectURL(stagedPreviewUrl);
      }
      setStagedFile(null);
      setStagedPreviewUrl(null);
      onUpdated(null, new Date().toISOString());
      setMessage({
        type: 'success',
        text: 'Homepage background removed. Default background restored.',
      });
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.message || 'Unable to remove the image. Please try again.',
      });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="bg-white rounded-[28px] shadow-[0_10px_30px_rgba(15,23,42,0.08)] border border-white/80 p-6 sm:p-8 mt-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-50 text-teal-700 text-xs font-bold uppercase tracking-[0.16em] mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            Website Customization
          </div>
          <h2 className="text-2xl font-serif font-bold text-slate-900">Homepage Appearance</h2>
          <p className="text-sm text-slate-500 mt-1">
            Customize the Hero Background Image shown on the {BRAND_NAME} customer homepage. Recommended: 1920 × 1080 (16:9), max 5 MB (JPG, PNG, WebP).
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            void handleSelectFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      {message && (
        <div
          className={`mb-5 p-4 rounded-2xl border text-sm font-medium flex items-center gap-2.5 ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 text-rose-500" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Customer Hero Preview */}
        <div className="lg:col-span-7 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Hero Background Image Preview</span>
            {stagedPreviewUrl ? (
              <span className="text-amber-600">Unpublished Preview — Click Save &amp; Publish</span>
            ) : resolvedPublishedUrl ? (
              <span className="text-emerald-600">Published Live</span>
            ) : (
              <span className="text-slate-400">Default White Background</span>
            )}
          </div>

          <div className="relative rounded-2xl overflow-hidden border border-slate-200 aspect-video flex items-center justify-center p-6 text-center bg-white shadow-inner">
            {hasImage && activePreviewUrl && (
              <>
                <img
                  src={activePreviewUrl}
                  alt={`${BRAND_NAME} Hero Preview`}
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/50 to-black/65" />
              </>
            )}

            <div className="relative z-10 max-w-md mx-auto space-y-3">
              <h3
                className={`text-xl sm:text-2xl font-black italic tracking-tight ${
                  hasImage ? 'text-white' : 'text-slate-900'
                }`}
              >
                Your Game. Your Arena.{' '}
                <span className={hasImage ? 'text-emerald-400' : 'text-emerald-600'}>
                  {BRAND_NAME}.
                </span>
              </h3>
              <p
                className={`text-xs sm:text-sm font-semibold ${
                  hasImage ? 'text-gray-100' : 'text-slate-500'
                }`}
              >
                Experience your next game at {BRAND_NAME}. Check live availability, reserve your favourite time slot, and book online in seconds.
              </p>
              <div className="pt-1">
                <span className="inline-flex items-center px-5 py-2 rounded-2xl bg-emerald-500 text-black font-black text-xs shadow-md">
                  Book Now <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Upload Dropzone & Controls */}
        <div className="lg:col-span-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleSelectFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => !uploading && !removing && fileInputRef.current?.click()}
            className={`rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${
              isDragging
                ? 'border-teal-500 bg-teal-50/70'
                : 'border-slate-200 hover:border-teal-400 bg-slate-50/60'
            }`}
          >
            <div className="w-12 h-12 rounded-2xl bg-teal-100 text-teal-600 flex items-center justify-center mx-auto mb-3">
              <ImageIcon className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-700">
              Drag &amp; drop a turf photo here, or click to browse
            </p>
            <p className="text-xs text-slate-500 mt-1">
              JPG, JPEG, PNG, or WebP • Max 5 MB • 16:9 recommended
            </p>
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-slate-600">
                <span>Uploading image...</span>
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

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={uploading || removing}
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold shadow-sm transition-all disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {hasImage ? 'Change Image' : 'Upload Image'}
            </button>

            <button
              type="button"
              disabled={!stagedFile || uploading || removing}
              onClick={handleSaveAndPublish}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-teal-500 hover:bg-teal-600 text-white text-sm font-semibold shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? (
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

          {(publishedUrl || stagedPreviewUrl) && (
            <button
              type="button"
              disabled={uploading || removing}
              onClick={handleRemoveImage}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-600 text-sm font-semibold transition-all disabled:opacity-50"
            >
              {removing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Removing...
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  Remove Image
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
