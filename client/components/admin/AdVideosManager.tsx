"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Film,
  UploadCloud,
  Link2,
  Trash2,
  Eye,
  EyeOff,
  Pencil,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  Loader2,
  ShieldAlert,
  PlayCircle,
  Clock,
  Repeat,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/AuthProvider";
import type { HomeAdVideoDTO } from "@/lib/types";

export type AdVideoItem = HomeAdVideoDTO;

function formatDuration(seconds: number | null): string {
  if (!seconds || !Number.isFinite(seconds)) return "";
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function AdVideosManager({ compactHeader = false }: { compactHeader?: boolean }) {
  const { user, loading: authLoading } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [videos, setVideos] = useState<AdVideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadMode, setUploadMode] = useState<"file" | "url">("file");

  // New ad form state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [ctaText, setCtaText] = useState("");
  const [ctaLink, setCtaLink] = useState("");
  const [isActiveOnCreate, setIsActiveOnCreate] = useState(true);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState<string>("");

  // Edit / Reorder / Delete state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    title: "",
    subtitle: "",
    ctaText: "",
    ctaLink: "",
  });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdVideoItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [mounted, setMounted] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    return () => {
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
    };
  }, [previewObjectUrl]);

  const fetchVideos = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/ad-videos", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setVideos(data.videos || []);
      } else if (res.status !== 403 && res.status !== 401) {
        toast.error("Failed to fetch ad videos");
      }
    } catch (err) {
      console.error("[AdVideosManager] Fetch error:", err);
      toast.error("Network error while loading ad videos");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading && isAdmin) {
      fetchVideos();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, isAdmin]);

  const handleFileChange = (file: File | null) => {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      setPreviewObjectUrl(null);
    }
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const allowedTypes = ["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"];
    if (!allowedTypes.includes(file.type)) {
      toast.error("Please select a valid video file (MP4, WebM, or MOV).");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      toast.error("Video file exceeds the 100MB upload limit.");
      return;
    }

    setSelectedFile(file);
    setPreviewObjectUrl(URL.createObjectURL(file));

    if (!title.trim()) {
      const baseName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim();
      setTitle(baseName);
    }
  };

  const uploadToCloudinarySigned = (
    file: File,
    sigData: {
      signature: string;
      timestamp: number;
      cloudName: string;
      apiKey: string;
      folder: string;
    }
  ): Promise<{ secure_url: string; public_id: string; duration?: number }> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      formData.append("file", file);
      formData.append("api_key", sigData.apiKey);
      formData.append("timestamp", String(sigData.timestamp));
      formData.append("signature", sigData.signature);
      formData.append("folder", sigData.folder);

      xhr.upload.addEventListener("progress", (evt) => {
        if (evt.lengthComputable) {
          const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
          setUploadProgress(pct);
        }
      });

      xhr.addEventListener("load", () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const parsed = JSON.parse(xhr.responseText);
            setUploadProgress(100);
            resolve(parsed);
          } catch {
            reject(new Error("Invalid response from Cloudinary."));
          }
        } else {
          try {
            const errBody = JSON.parse(xhr.responseText);
            reject(new Error(errBody?.error?.message || "Cloudinary upload failed."));
          } catch {
            reject(new Error(`Cloudinary upload failed (${xhr.status}).`));
          }
        }
      });

      xhr.addEventListener("error", () => {
        reject(new Error("Network error while uploading video to Cloudinary."));
      });

      xhr.open(
        "POST",
        `https://api.cloudinary.com/v1_1/${sigData.cloudName}/video/upload`
      );
      xhr.send(formData);
    });
  };

  const handleSubmitNewAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Please enter a title for the ad video.");
      return;
    }

    if (uploadMode === "file" && !selectedFile) {
      toast.error("Please choose a video file to upload.");
      return;
    }

    if (uploadMode === "url" && !manualUrl.trim()) {
      toast.error("Please enter a valid video URL.");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    try {
      let videoUrl = manualUrl.trim();
      let publicId: string | null = null;
      let duration: number | null = null;

      if (uploadMode === "file" && selectedFile) {
        setUploadStage("Preparing secure upload...");
        const sigRes = await fetch("/api/admin/ad-videos/upload-signature", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: selectedFile.name,
            fileType: selectedFile.type,
            fileSize: selectedFile.size,
          }),
        });

        const sigData = await sigRes.json();
        if (!sigRes.ok) {
          throw new Error(sigData?.error || "Failed to authorize video upload.");
        }

        setUploadStage("Uploading video to media CDN...");
        const cldResult = await uploadToCloudinarySigned(selectedFile, sigData);
        videoUrl = cldResult.secure_url;
        publicId = cldResult.public_id || null;
        duration = typeof cldResult.duration === "number" ? cldResult.duration : null;
      }

      setUploadStage("Saving ad campaign to landing playlist...");
      const saveRes = await fetch("/api/admin/ad-videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          subtitle: subtitle.trim() || null,
          videoUrl,
          publicId,
          ctaText: ctaText.trim() || null,
          ctaLink: ctaLink.trim() || null,
          duration,
          isActive: isActiveOnCreate,
        }),
      });

      const saveData = await saveRes.json();
      if (!saveRes.ok) {
        throw new Error(saveData?.error || "Failed to save ad video.");
      }

      toast.success("Ad video added to the landing screen loop!");
      setSelectedFile(null);
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
        setPreviewObjectUrl(null);
      }
      if (fileInputRef.current) fileInputRef.current.value = "";
      setManualUrl("");
      setTitle("");
      setSubtitle("");
      setCtaText("");
      setCtaLink("");
      setIsActiveOnCreate(true);
      await fetchVideos();
    } catch (err: unknown) {
      console.error("[AdVideosManager] Upload/save error:", err);
      toast.error(err instanceof Error ? err.message : "Failed to upload ad video.");
    } finally {
      setIsUploading(false);
      setUploadStage("");
      setUploadProgress(0);
    }
  };

  const handleToggleActive = async (video: AdVideoItem) => {
    setSavingId(video.id);
    try {
      const res = await fetch(`/api/admin/ad-videos/${video.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !video.isActive }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || "Failed to update status.");
      }
      toast.success(video.isActive ? "Ad paused from landing loop." : "Ad activated in landing loop!");
      await fetchVideos();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setSavingId(null);
    }
  };

  const startEditing = (video: AdVideoItem) => {
    setEditingId(video.id);
    setEditForm({
      title: video.title,
      subtitle: video.subtitle || "",
      ctaText: video.ctaText || "",
      ctaLink: video.ctaLink || "",
    });
  };

  const saveEdit = async (id: string) => {
    if (!editForm.title.trim()) {
      toast.error("Title cannot be empty.");
      return;
    }
    setSavingId(id);
    try {
      const res = await fetch(`/api/admin/ad-videos/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editForm.title.trim(),
          subtitle: editForm.subtitle.trim() || null,
          ctaText: editForm.ctaText.trim() || null,
          ctaLink: editForm.ctaLink.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || "Failed to update ad details.");
      }
      toast.success("Ad details updated.");
      setEditingId(null);
      await fetchVideos();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update ad.");
    } finally {
      setSavingId(null);
    }
  };

  const handleMove = async (index: number, direction: "up" | "down") => {
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= videos.length) return;

    const next = [...videos];
    const [moved] = next.splice(index, 1);
    next.splice(swapIndex, 0, moved);
    setVideos(next);
    setReordering(true);

    try {
      const res = await fetch("/api/admin/ad-videos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds: next.map((v) => v.id) }),
      });
      if (!res.ok) {
        throw new Error("Reorder failed");
      }
      const data = await res.json();
      if (data.videos) setVideos(data.videos);
      toast.success("Loop order updated.");
    } catch {
      toast.error("Failed to save new loop order.");
      fetchVideos();
    } finally {
      setReordering(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/admin/ad-videos/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || "Delete failed.");
      }
      toast.success("Ad video removed from landing loop.");
      setDeleteTarget(null);
      await fetchVideos();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete ad video.");
    } finally {
      setIsDeleting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="rounded-[24px] border border-[#F0ECE0] bg-white p-8 flex items-center justify-center gap-3 text-sm text-[#6B6A66]">
        <Loader2 className="w-5 h-5 animate-spin text-[#C4912A]" />
        Verifying admin clearance...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="rounded-[24px] border border-[#F0ECE0] bg-[#FFFBF2] p-8 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-[#FEE4E2] text-[#B42318] flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-extrabold text-[#15130D]">Admin Access Required</h3>
        <p className="text-sm text-[#6B6A66] max-w-md mx-auto">
          Only platform administrators can upload, reorder, or remove landing screen ad videos.
        </p>
      </div>
    );
  }

  const activeCount = videos.filter((v) => v.isActive).length;

  return (
    <div id="ad-videos" className="space-y-6 w-full">
      {/* ─── Section Header Banner ─── */}
      {!compactHeader && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-[#F0ECE0]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-[0.14em] bg-[#FBF1D6] text-[#7A560A]">
                Admin Media Studio
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-[0.14em] bg-[#E2F5EE] text-[#0B7A57]">
                <Repeat className="w-3 h-3" />
                {activeCount} Active in Loop
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-[#15130D]">
              Landing Screen Ad Videos
            </h1>
            <p className="text-sm text-[#6B6A66] mt-0.5">
              Upload promotional or partner ad videos that play one by one in a continuous loop inside a control-free floating screen on the landing page.
            </p>
          </div>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-gold-primary self-start md:self-auto"
          >
            <ExternalLink className="w-4 h-4 stroke-[1.8]" />
            Preview Floating Ads Live
          </a>
        </div>
      )}

      {/* ─── Upload & Create Ad Card ─── */}
      <form
        onSubmit={handleSubmitNewAd}
        className="rounded-[24px] border border-[#F0ECE0] bg-gradient-to-b from-white to-[#FFFBF0] p-6 md:p-8 shadow-[0_4px_20px_rgba(0,0,0,0.03)] space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-[16px] bg-[#FBF1D6] text-[#C4912A] flex items-center justify-center shrink-0">
              <Film className="w-6 h-6 stroke-[1.8]" />
            </div>
            <div>
              <h2 className="text-base md:text-lg font-extrabold tracking-wider uppercase text-[#15130D]">
                Upload New Ad Video
              </h2>
              <p className="text-xs text-[#6B6A66]">
                Supports MP4, WebM, or MOV up to 100 MB (streamed smoothly via CDN).
              </p>
            </div>
          </div>

          {/* Mode Toggle */}
          <div className="inline-flex p-1 rounded-full bg-[#F4F4F7] border border-[#ECE7DA] self-start">
            <button
              type="button"
              onClick={() => setUploadMode("file")}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                uploadMode === "file"
                  ? "bg-white text-[#7A560A] shadow-sm"
                  : "text-[#6B6A66] hover:text-[#15130D]"
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              Upload Video File
            </button>
            <button
              type="button"
              onClick={() => setUploadMode("url")}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                uploadMode === "url"
                  ? "bg-white text-[#7A560A] shadow-sm"
                  : "text-[#6B6A66] hover:text-[#15130D]"
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              Paste Video URL
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: File dropzone / URL & Video preview */}
          <div className="lg:col-span-5 space-y-4">
            {uploadMode === "file" ? (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const dropped = e.dataTransfer.files?.[0] || null;
                  handleFileChange(dropped);
                }}
                onClick={() => !isUploading && fileInputRef.current?.click()}
                className="border-2 border-dashed border-[#D8CEB4] hover:border-[#C4912A] bg-[#FFFDF7] rounded-2xl p-6 text-center cursor-pointer transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                />
                <div className="w-12 h-12 rounded-2xl bg-[#FBF1D6] text-[#C4912A] flex items-center justify-center mx-auto mb-3">
                  <UploadCloud className="w-6 h-6" />
                </div>
                {selectedFile ? (
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#15130D] truncate">{selectedFile.name}</p>
                    <p className="text-xs text-[#6B6A66]">
                      {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Click to change file
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#15130D]">
                      Click or drag &amp; drop ad video here
                    </p>
                    <p className="text-xs text-[#6B6A66]">MP4, WebM, MOV · Recommended 16:9</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#6B6A66]">
                  Direct Video URL (HTTPS MP4 / WebM)
                </label>
                <input
                  type="url"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  placeholder="https://res.cloudinary.com/.../video.mp4"
                  className="w-full h-11 px-4 rounded-xl border border-[#ECE7DA] bg-white text-sm text-[#15130D] focus:outline-none focus:ring-2 focus:ring-[#C4912A]/40"
                />
              </div>
            )}

            {(previewObjectUrl || (uploadMode === "url" && manualUrl.trim())) && (
              <div className="rounded-2xl overflow-hidden border border-[#ECE7DA] bg-black aspect-video relative">
                <video
                  src={uploadMode === "file" ? previewObjectUrl || undefined : manualUrl.trim()}
                  controls
                  muted
                  playsInline
                  className="w-full h-full object-contain"
                />
              </div>
            )}
          </div>

          {/* Right: Metadata Fields */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#6B6A66]">
                Ad Title <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Premium Basmati Export Campaign"
                maxLength={120}
                className="w-full h-11 px-4 rounded-xl border border-[#ECE7DA] bg-white text-sm text-[#15130D] focus:outline-none focus:ring-2 focus:ring-[#C4912A]/40"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#6B6A66]">
                Subtitle / Description (Optional)
              </label>
              <textarea
                rows={2}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Short campaign tagline shown beside the video player"
                maxLength={280}
                className="w-full p-3.5 rounded-xl border border-[#ECE7DA] bg-white text-sm text-[#15130D] focus:outline-none focus:ring-2 focus:ring-[#C4912A]/40 resize-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#6B6A66]">
                Button Label (Optional)
              </label>
              <input
                type="text"
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                placeholder="e.g., Request Quote"
                maxLength={48}
                className="w-full h-11 px-4 rounded-xl border border-[#ECE7DA] bg-white text-sm text-[#15130D] focus:outline-none focus:ring-2 focus:ring-[#C4912A]/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#6B6A66]">
                Button Destination Link (Optional)
              </label>
              <input
                type="text"
                value={ctaLink}
                onChange={(e) => setCtaLink(e.target.value)}
                placeholder="e.g., /products or https://..."
                className="w-full h-11 px-4 rounded-xl border border-[#ECE7DA] bg-white text-sm text-[#15130D] focus:outline-none focus:ring-2 focus:ring-[#C4912A]/40"
              />
            </div>

            <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isActiveOnCreate}
                  onChange={(e) => setIsActiveOnCreate(e.target.checked)}
                  className="w-4 h-4 accent-[#C4912A] rounded"
                />
                <span className="text-sm font-semibold text-[#15130D]">
                  Publish immediately in landing screen loop
                </span>
              </label>

              <button
                type="submit"
                disabled={isUploading}
                className="btn-gold-primary disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {uploadProgress > 0 ? `Uploading ${uploadProgress}%` : "Saving..."}
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-4 h-4" />
                    Upload &amp; Add to Loop
                  </>
                )}
              </button>
            </div>

            {isUploading && (
              <div className="sm:col-span-2 space-y-1.5 pt-1">
                <div className="flex justify-between text-xs font-semibold text-[#7A560A]">
                  <span>{uploadStage}</span>
                  {uploadProgress > 0 && <span>{uploadProgress}%</span>}
                </div>
                <div className="w-full h-2 rounded-full bg-[#FBF1D6] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#C4912A] to-[#EBC964] transition-all duration-200"
                    style={{ width: `${Math.max(uploadProgress, 8)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </form>

      {/* ─── Ad Playlist Queue ─── */}
      <div className="rounded-[24px] border border-[#F0ECE0] bg-white p-6 md:p-8 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <PlayCircle className="w-5 h-5 text-[#C4912A]" />
            <h3 className="text-sm md:text-base font-extrabold uppercase tracking-wider text-[#15130D]">
              Landing Screen Ad Loop Queue ({videos.length})
            </h3>
          </div>
          <span className="text-xs text-[#6B6A66]">
            Active ads play sequentially 1 → {Math.max(activeCount, 1)} and repeat automatically.
          </span>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-3 text-sm text-[#6B6A66]">
            <Loader2 className="w-5 h-5 animate-spin text-[#C4912A]" />
            Loading ad videos...
          </div>
        ) : videos.length === 0 ? (
          <div className="border-2 border-dashed border-[#ECE7DA] rounded-2xl py-12 px-6 text-center space-y-2">
            <Film className="w-10 h-10 text-[#C4912A]/60 mx-auto" />
            <p className="text-base font-bold text-[#15130D]">No ad videos uploaded yet</p>
            <p className="text-sm text-[#6B6A66] max-w-md mx-auto">
              Upload your first video above to activate the looping Ads section on the landing screen.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {videos.map((video, index) => {
              const isEditing = editingId === video.id;
              const isBusy = savingId === video.id || reordering;

              return (
                <div
                  key={video.id}
                  className="rounded-2xl border border-[#ECE7DA] bg-[#FFFDF8] p-4 flex flex-col lg:flex-row gap-4 items-start lg:items-center"
                >
                  {/* Order index + Reorder controls */}
                  <div className="flex lg:flex-col items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={index === 0 || isBusy}
                      onClick={() => handleMove(index, "up")}
                      className="w-8 h-8 rounded-lg border border-[#ECE7DA] bg-white flex items-center justify-center text-[#4A483F] hover:text-[#15130D] disabled:opacity-35"
                      title="Move earlier in loop"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <span className="w-8 h-8 rounded-lg bg-[#FBF1D6] text-[#7A560A] text-xs font-extrabold flex items-center justify-center">
                      #{index + 1}
                    </span>
                    <button
                      type="button"
                      disabled={index === videos.length - 1 || isBusy}
                      onClick={() => handleMove(index, "down")}
                      className="w-8 h-8 rounded-lg border border-[#ECE7DA] bg-white flex items-center justify-center text-[#4A483F] hover:text-[#15130D] disabled:opacity-35"
                      title="Move later in loop"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Video Preview */}
                  <div className="w-full lg:w-64 aspect-video rounded-xl overflow-hidden bg-black border border-[#ECE7DA] shrink-0">
                    <video
                      src={video.videoUrl}
                      controls
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-contain"
                    />
                  </div>

                  {/* Metadata / Inline Editor */}
                  <div className="flex-1 min-w-0 w-full space-y-2">
                    {isEditing ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={editForm.title}
                          onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                          placeholder="Ad Title"
                          className="sm:col-span-2 h-10 px-3 rounded-lg border border-[#ECE7DA] bg-white text-sm text-[#15130D]"
                        />
                        <input
                          type="text"
                          value={editForm.subtitle}
                          onChange={(e) => setEditForm((f) => ({ ...f, subtitle: e.target.value }))}
                          placeholder="Subtitle (optional)"
                          className="sm:col-span-2 h-10 px-3 rounded-lg border border-[#ECE7DA] bg-white text-sm text-[#15130D]"
                        />
                        <input
                          type="text"
                          value={editForm.ctaText}
                          onChange={(e) => setEditForm((f) => ({ ...f, ctaText: e.target.value }))}
                          placeholder="Button Text (optional)"
                          className="h-10 px-3 rounded-lg border border-[#ECE7DA] bg-white text-sm text-[#15130D]"
                        />
                        <input
                          type="text"
                          value={editForm.ctaLink}
                          onChange={(e) => setEditForm((f) => ({ ...f, ctaLink: e.target.value }))}
                          placeholder="Button Link (optional)"
                          className="h-10 px-3 rounded-lg border border-[#ECE7DA] bg-white text-sm text-[#15130D]"
                        />
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-base font-extrabold text-[#15130D] truncate">
                            {video.title}
                          </h4>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              video.isActive
                                ? "bg-[#E2F5EE] text-[#0B7A57]"
                                : "bg-[#F4F4F7] text-[#6B6A66]"
                            }`}
                          >
                            {video.isActive ? "Live in Loop" : "Paused"}
                          </span>
                          {video.duration ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FBF1D6] text-[#7A560A]">
                              <Clock className="w-3 h-3" />
                              {formatDuration(video.duration)}
                            </span>
                          ) : null}
                        </div>

                        {video.subtitle && (
                          <p className="text-sm text-[#4A483F] line-clamp-2">{video.subtitle}</p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B6A66]">
                          <span className="truncate max-w-xs">{video.videoUrl}</span>
                          {video.ctaText && (
                            <span className="text-[#7A560A] font-semibold">
                              CTA: &ldquo;{video.ctaText}&rdquo; → {video.ctaLink || "/products"}
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 self-end lg:self-center shrink-0">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => saveEdit(video.id)}
                          className="h-9 px-3 rounded-lg bg-[#0B7A57] text-white text-xs font-bold flex items-center gap-1 hover:opacity-90"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Save
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setEditingId(null)}
                          className="h-9 px-3 rounded-lg bg-[#F4F4F7] text-[#4A483F] text-xs font-bold hover:bg-[#E7E7EC]"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEditing(video)}
                        className="h-9 w-9 rounded-lg border border-[#ECE7DA] bg-white text-[#4A483F] hover:text-[#7A560A] hover:bg-[#FBF1D6] flex items-center justify-center transition-colors"
                        title="Edit ad metadata"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(video)}
                      className={`h-9 w-9 rounded-lg border flex items-center justify-center transition-colors ${
                        video.isActive
                          ? "border-[#ECE7DA] bg-white text-[#4A483F] hover:bg-[#FBF1D6] hover:text-[#7A560A]"
                          : "border-[#0B7A57]/20 bg-[#E2F5EE] text-[#0B7A57]"
                      }`}
                      title={video.isActive ? "Pause from loop" : "Activate in loop"}
                    >
                      {video.isActive ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(video)}
                      className="h-9 w-9 rounded-lg bg-[#FEE4E2] text-[#B42318] hover:bg-[#B42318] hover:text-white flex items-center justify-center transition-colors"
                      title="Delete ad video"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation Portal */}
      {mounted &&
        deleteTarget &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-md"
              onClick={() => !isDeleting && setDeleteTarget(null)}
            />
            <div className="relative w-full max-w-md bg-white border border-[#F0ECE0] rounded-2xl shadow-2xl p-6 z-[10000]">
              <button
                type="button"
                onClick={() => !isDeleting && setDeleteTarget(null)}
                className="absolute top-4 right-4 p-1.5 text-[#6B6A66] hover:text-[#15130D] rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-2xl bg-[#FEE4E2] text-[#B42318] flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="flex-1 pr-4">
                  <h3 className="text-lg font-extrabold text-[#15130D]">Delete Ad Video</h3>
                  <p className="mt-1.5 text-sm text-[#4A483F] leading-relaxed">
                    Are you sure you want to permanently delete{" "}
                    <strong className="text-[#15130D]">&ldquo;{deleteTarget.title}&rdquo;</strong>?
                  </p>
                  <p className="mt-1 text-xs text-[#6B6A66]">
                    It will be removed from the landing page loop immediately.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t border-[#F0ECE0]">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#ECE7DA] text-[#4A483F] hover:bg-[#F4F4F7] text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleDeleteConfirm}
                  className="px-4 py-2 rounded-xl bg-[#B42318] hover:bg-red-700 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Deleting...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      Delete Video
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
