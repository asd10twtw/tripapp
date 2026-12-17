export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  maxBytes?: number;
}

export interface PixelCropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

const DEFAULT_MAX_DATA_URL_BYTES = 700 * 1024; // Keep safely under Firestore 1MB document limit

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function encodeCanvasToWebP(canvas: HTMLCanvasElement, quality: number): string {
  const clampedQuality = Math.max(0.1, Math.min(1, quality));
  const webpDataUrl = canvas.toDataURL('image/webp', clampedQuality);
  if (webpDataUrl.startsWith('data:image/webp')) {
    return webpDataUrl;
  }
  const jpegDataUrl = canvas.toDataURL('image/jpeg', clampedQuality);
  return jpegDataUrl.startsWith('data:image/') ? jpegDataUrl : '';
}

function drawScaledCanvas(
  source: CanvasImageSource,
  width: number,
  height: number
): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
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
 * maxWidth/maxHeight, encodes it as WebP (falling back to JPEG if unsupported),
 * and iteratively lowers quality/dimensions if needed to stay under maxBytes.
 */
export async function compressImageToWebP(
  fileOrCanvas: File | HTMLCanvasElement | string,
  options?: CompressImageOptions
): Promise<string> {
  const maxWidth = options?.maxWidth ?? 1200;
  const maxHeight = options?.maxHeight ?? maxWidth;
  const initialQuality = options?.quality ?? 0.8;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_DATA_URL_BYTES;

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
    let currentWidth = Math.max(1, Math.round(srcWidth * scale));
    let currentHeight = Math.max(1, Math.round(srcHeight * scale));

    let workingCanvas: HTMLCanvasElement | null =
      fileOrCanvas instanceof HTMLCanvasElement &&
      currentWidth === srcWidth &&
      currentHeight === srcHeight
        ? fileOrCanvas
        : drawScaledCanvas(source, currentWidth, currentHeight);

    if (!workingCanvas) {
      return '';
    }

    let currentQuality = initialQuality;
    let encoded = encodeCanvasToWebP(workingCanvas, currentQuality);
    if (!encoded) {
      return '';
    }

    // Iteratively lower quality, then scale down dimensions if still above maxBytes
    const qualitySteps = [0.7, 0.58, 0.46, 0.35];
    for (const q of qualitySteps) {
      if (encoded.length <= maxBytes) break;
      if (q < currentQuality) {
        currentQuality = q;
        const candidate = encodeCanvasToWebP(workingCanvas, currentQuality);
        if (candidate) encoded = candidate;
      }
    }

    let resizeAttempts = 0;
    while (encoded.length > maxBytes && resizeAttempts < 4 && (currentWidth > 240 || currentHeight > 240)) {
      resizeAttempts += 1;
      currentWidth = Math.max(160, Math.round(currentWidth * 0.78));
      currentHeight = Math.max(160, Math.round(currentHeight * 0.78));
      const resizedCanvas = drawScaledCanvas(workingCanvas, currentWidth, currentHeight);
      if (!resizedCanvas) break;
      workingCanvas = resizedCanvas;

      for (const q of [0.65, 0.5, 0.38, 0.28]) {
        const candidate = encodeCanvasToWebP(workingCanvas, q);
        if (candidate) encoded = candidate;
        if (encoded.length <= maxBytes) break;
      }
    }

    return encoded.startsWith('data:image/') ? encoded : '';
  } finally {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
    }
  }
}
