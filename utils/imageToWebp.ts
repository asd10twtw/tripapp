export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
}

export interface PixelCropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function encodeCanvasToWebP(canvas: HTMLCanvasElement, quality: number): string {
  const webpDataUrl = canvas.toDataURL('image/webp', quality);
  if (webpDataUrl.startsWith('data:image/webp')) {
    return webpDataUrl;
  }
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Crops an image source using pixel coordinates and returns the cropped canvas.
 */
export async function cropImageToCanvas(
  imageSrc: string,
  pixelCrop: PixelCropArea
): Promise<HTMLCanvasElement> {
  const image = await loadImage(imageSrc);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context');
  }

  const width = Math.max(1, Math.round(pixelCrop.width));
  const height = Math.max(1, Math.round(pixelCrop.height));
  canvas.width = width;
  canvas.height = height;

  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    width,
    height
  );

  return canvas;
}

/**
 * Scales a File, HTMLCanvasElement, or image data URL proportionally within
 * maxWidth/maxHeight and encodes it as WebP (falling back to JPEG if unsupported).
 */
export async function compressImageToWebP(
  fileOrCanvas: File | HTMLCanvasElement | string,
  options?: CompressImageOptions
): Promise<string> {
  const maxWidth = options?.maxWidth ?? 1200;
  const maxHeight = options?.maxHeight ?? maxWidth;
  const quality = options?.quality ?? 0.8;

  let source: CanvasImageSource;
  let srcWidth: number;
  let srcHeight: number;
  let objectUrlToRevoke: string | null = null;

  try {
    if (fileOrCanvas instanceof HTMLCanvasElement) {
      source = fileOrCanvas;
      srcWidth = fileOrCanvas.width;
      srcHeight = fileOrCanvas.height;
    } else if (typeof fileOrCanvas === 'string') {
      const img = await loadImage(fileOrCanvas);
      source = img;
      srcWidth = img.naturalWidth || img.width;
      srcHeight = img.naturalHeight || img.height;
    } else {
      objectUrlToRevoke = URL.createObjectURL(fileOrCanvas);
      const img = await loadImage(objectUrlToRevoke);
      source = img;
      srcWidth = img.naturalWidth || img.width;
      srcHeight = img.naturalHeight || img.height;
    }

    if (srcWidth <= 0 || srcHeight <= 0) {
      return '';
    }

    const scale = Math.min(1, maxWidth / srcWidth, maxHeight / srcHeight);
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    if (
      fileOrCanvas instanceof HTMLCanvasElement &&
      targetWidth === srcWidth &&
      targetHeight === srcHeight
    ) {
      return encodeCanvasToWebP(fileOrCanvas, quality);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return '';
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    return encodeCanvasToWebP(canvas, quality);
  } finally {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
    }
  }
}
