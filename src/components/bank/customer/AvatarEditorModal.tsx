import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  User,
  Upload,
  Trash2,
  X,
  RotateCw,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Move,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export interface AvatarEditorModalProps {
  open: boolean;
  currentAvatarUrl: string | null;
  onClose: () => void;
  onSave: (dataUrl: string) => void;
  onRemove: () => void;
}

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const OUTPUT_SIZE = 400; // 400x400 px square output
const PREVIEW_SIZE = 176; // w-44 h-44 (176px)

/**
 * Renders the transformed (zoomed, panned, rotated) image onto an offscreen
 * square canvas and returns a compact JPEG data URL. Falls back to the
 * original source string if 2D canvas is unavailable (e.g. in jsdom tests).
 */
async function renderCroppedAvatar(
  imageSrc: string,
  zoom: number,
  offsetX: number,
  offsetY: number,
  rotation: number,
): Promise<string> {
  if (typeof document === "undefined") return imageSrc;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settled = false;
    const finish = (result: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      resolve(result);
    };

    const timeoutId = setTimeout(() => finish(imageSrc), 800);

    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");

      if (!ctx) {
        finish(imageSrc);
        return;
      }

      const scaleFactor = OUTPUT_SIZE / PREVIEW_SIZE;
      ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

      // Compute cover-fit dimensions matching CSS object-cover in a square container
      const isRotated90or270 = rotation % 180 !== 0;
      const naturalW = isRotated90or270 ? img.naturalHeight : img.naturalWidth;
      const naturalH = isRotated90or270 ? img.naturalWidth : img.naturalHeight;

      if (!naturalW || !naturalH) {
        finish(imageSrc);
        return;
      }

      const baseScale = Math.max(OUTPUT_SIZE / naturalW, OUTPUT_SIZE / naturalH);

      ctx.save();
      ctx.translate(
        OUTPUT_SIZE / 2 + offsetX * scaleFactor,
        OUTPUT_SIZE / 2 + offsetY * scaleFactor,
      );
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(zoom * baseScale, zoom * baseScale);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();

      try {
        finish(canvas.toDataURL("image/jpeg", 0.9));
      } catch {
        finish(imageSrc);
      }
    };

    img.onerror = () => finish(imageSrc);
    img.src = imageSrc;
  });
}

export function AvatarEditorModal({
  open,
  currentAvatarUrl,
  onClose,
  onSave,
  onRemove,
}: AvatarEditorModalProps) {
  const [selectedImage, setSelectedImage] = useState<string | null>(currentAvatarUrl);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(
    null,
  );

  // Reset editor state whenever the modal opens
  useEffect(() => {
    if (open) {
      setSelectedImage(currentAvatarUrl);
      setZoomLevel(1);
      setRotation(0);
      setOffset({ x: 0, y: 0 });
      setPhotoError("");
      setIsSaving(false);
    }
  }, [open, currentAvatarUrl]);

  const processFile = useCallback((file: File | undefined) => {
    setPhotoError("");
    if (!file) return;

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setPhotoError("Please select a valid image file (JPG, PNG, or WebP).");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setPhotoError("Image size must be less than 5 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setSelectedImage(reader.result as string);
      setZoomLevel(1);
      setRotation(0);
      setOffset({ x: 0, y: 0 });
    };
    reader.onerror = () => {
      setPhotoError("Unable to read the selected image file.");
    };
    reader.readAsDataURL(file);
  }, []);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    processFile(e.target.files?.[0]);
    // Clear input so the same file can be re-selected if needed
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    processFile(e.dataTransfer.files?.[0]);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!selectedImage) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const maxOffset = Math.max(40, (zoomLevel - 1) * 90 + 40);
    setOffset({
      x: Math.max(-maxOffset, Math.min(maxOffset, dragStartRef.current.originX + dx)),
      y: Math.max(-maxOffset, Math.min(maxOffset, dragStartRef.current.originY + dy)),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleResetAdjustments = () => {
    setZoomLevel(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handleSavePhoto = async () => {
    if (!selectedImage || isSaving) return;
    setIsSaving(true);
    try {
      const cropped = await renderCroppedAvatar(
        selectedImage,
        zoomLevel,
        offset.x,
        offset.y,
        rotation,
      );
      onSave(cropped);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemovePhoto = () => {
    onRemove();
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-photo-title"
    >
      <div className="bg-background border border-border/80 rounded-xl shadow-2xl max-w-md w-full p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-border/40 pb-3">
          <div>
            <h3
              id="edit-profile-photo-title"
              className="text-base font-serif font-bold text-foreground"
            >
              Edit Profile Photograph
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Upload, drag to reposition, zoom, or rotate your profile picture.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile picture editor"
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 text-center">
          {/* Interactive Circular Preview & Drag-to-Reposition / Drop Target */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`w-44 h-44 rounded-full mx-auto overflow-hidden border-2 shadow-inner bg-muted/60 flex items-center justify-center relative select-none touch-none transition-colors ${
              isDragOver
                ? "border-[#C6A66B] ring-4 ring-[#C6A66B]/25"
                : "border-[#C6A66B]"
            } ${selectedImage ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-default"}`}
          >
            {selectedImage ? (
              <img
                src={selectedImage}
                alt="Profile picture preview"
                draggable={false}
                style={{
                  transform: `translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${zoomLevel})`,
                }}
                className="w-full h-full object-cover pointer-events-none"
              />
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-muted-foreground px-4">
                <User className="h-14 w-14" />
                <span className="text-[10px]">Drop an image here</span>
              </div>
            )}
          </div>

          {selectedImage && (
            <div className="space-y-2.5 max-w-xs mx-auto">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Move className="h-3 w-3 text-[#C6A66B]" />
                  Drag photo to reposition
                </span>
                <span className="font-mono">{Math.round(zoomLevel * 100)}%</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoomLevel((z) => Math.max(1, +(z - 0.1).toFixed(2)))}
                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <input
                  type="range"
                  aria-label="Zoom level"
                  min="1"
                  max="3"
                  step="0.05"
                  value={zoomLevel}
                  onChange={(e) => setZoomLevel(parseFloat(e.target.value))}
                  className="w-full accent-[#C6A66B]"
                />
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoomLevel((z) => Math.min(3, +(z + 0.1).toFixed(2)))}
                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="text-[11px] h-7 px-2.5 gap-1"
                >
                  <RotateCw className="h-3 w-3 text-[#C6A66B]" />
                  <span>Rotate 90°</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetAdjustments}
                  className="text-[11px] h-7 px-2.5 gap-1 text-muted-foreground"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </Button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            aria-label="Upload profile picture"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleImageSelect}
            className="hidden"
          />

          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs gap-1.5"
            >
              <Upload className="h-3.5 w-3.5 text-[#C6A66B]" />
              <span>{selectedImage ? "Replace Image" : "Upload Image"}</span>
            </Button>

            {currentAvatarUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleRemovePhoto}
                className="text-xs text-rose-500 hover:text-rose-700 gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove Picture</span>
              </Button>
            )}
          </div>

          {photoError && (
            <p role="alert" className="text-xs text-rose-500">
              {photoError}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-border/40">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSavePhoto}
            disabled={!selectedImage || isSaving}
            className="bg-[#C6A66B] hover:bg-[#b5955a] text-[#101D32] font-semibold"
          >
            {isSaving ? "Saving..." : "Save Profile Picture"}
          </Button>
        </div>
      </div>
    </div>
  );
}
