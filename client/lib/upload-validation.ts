export const UPLOAD_RULES = {
  compliance: {
    allowedTypes: ["application/pdf", "image/jpeg", "image/png"],
    maxSize: 10 * 1024 * 1024, // 10MB
  },
  productImage: {
    allowedTypes: ["image/jpeg", "image/png", "image/webp"],
    maxSize: 5 * 1024 * 1024, // 5MB
  },
  messageAttachment: {
    allowedTypes: [
      "application/pdf", 
      "image/jpeg", 
      "image/png", 
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ],
    maxSize: 10 * 1024 * 1024, // 10MB
  },
  orderTradeDocument: {
    allowedTypes: ["application/pdf"],
    maxSize: 20 * 1024 * 1024, // 20MB
  },
  adVideo: {
    allowedTypes: ["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"],
    maxSize: 100 * 1024 * 1024, // 100MB (Cloudinary video upload limit on free tier)
  }
};

export interface FileValidationResult {
  isValid: boolean;
  error?: string;
  bucket?: "private" | "public_images";
}

const MIME_TYPE_EXTENSIONS: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "video/mp4": [".mp4", ".m4v"],
  "video/webm": [".webm"],
  "video/quicktime": [".mov"],
  "video/x-m4v": [".m4v"],
};

export function validateVideoMetadata(meta: {
  fileName: string;
  fileType: string;
  fileSize: number;
}): FileValidationResult {
  const rules = UPLOAD_RULES.adVideo;
  if (!meta.fileSize || meta.fileSize <= 0) {
    return { isValid: false, error: "Invalid video file size." };
  }
  if (meta.fileSize > rules.maxSize) {
    return {
      isValid: false,
      error: `Video size exceeds ${rules.maxSize / (1024 * 1024)}MB limit.`,
    };
  }
  if (!rules.allowedTypes.includes(meta.fileType)) {
    return {
      isValid: false,
      error: "Invalid video format. Supported formats: MP4, WebM, MOV.",
    };
  }
  const expectedExtensions = MIME_TYPE_EXTENSIONS[meta.fileType] || [];
  const lowerName = (meta.fileName || "").toLowerCase();
  if (!expectedExtensions.some((ext) => lowerName.endsWith(ext))) {
    return {
      isValid: false,
      error: "Video extension does not match its content type.",
    };
  }
  return { isValid: true, bucket: "public_images" };
}

export type UploadCategory = keyof typeof UPLOAD_RULES;

export function validateFileUpload(file: File, category: UploadCategory): FileValidationResult {
  const rules = UPLOAD_RULES[category];

  if (file.size > rules.maxSize) {
    return { isValid: false, error: `File size exceeds ${rules.maxSize / (1024 * 1024)}MB limit.` };
  }

  if (!rules.allowedTypes.includes(file.type)) {
    return { isValid: false, error: `Invalid file type. Allowed: ${rules.allowedTypes.join(", ")}` };
  }

  // Prevent MIME spoofing by verifying extension matches the expected type
  const expectedExtensions = MIME_TYPE_EXTENSIONS[file.type] || [];
  const fileName = file.name.toLowerCase();
  const hasValidExtension = expectedExtensions.some(ext => fileName.endsWith(ext));

  if (!hasValidExtension) {
    return { isValid: false, error: "File extension does not match the uploaded content type." };
  }

  const bucket = category === "productImage" ? "public_images" : "private";

  return { isValid: true, bucket };
}
