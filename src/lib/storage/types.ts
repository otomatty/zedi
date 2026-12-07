// ストレージプロバイダーのインターフェース定義

export interface UploadOptions {
  fileName?: string;
  folder?: string;
  onProgress?: (progress: UploadProgress) => void;
  signal?: AbortSignal;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  percentage: number;
}

export interface ConnectionTestResult {
  success: boolean;
  message: string;
  error?: string;
}

export interface StorageProviderInterface {
  readonly name: string;

  uploadImage(file: File, options?: UploadOptions): Promise<string>;

  testConnection(): Promise<ConnectionTestResult>;

  deleteImage?(url: string): Promise<void>;
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/");
}

export function generateFileName(file: File): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const extension = file.name.split(".").pop() || "png";
  return `zedi-${timestamp}-${random}.${extension}`;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Data URLからBase64部分のみを抽出
      const base64 = result.split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
