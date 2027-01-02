export function getStaffInitials(displayName) {
  const words = typeof displayName === 'string'
    ? displayName.trim().split(/\s+/).filter(Boolean)
    : [];
  if (words.length === 0) return 'KB';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export async function compressImageToWebpDataUrl(file, { maxSize = 256, quality = 0.82 } = {}) {
  if (!file || typeof window === 'undefined') return '';

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });

  if (!dataUrl || typeof document === 'undefined') return dataUrl;

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Imagen no válida.'));
      image.src = dataUrl;
    });

    const scale = Math.min(1, maxSize / Math.max(img.width || maxSize, img.height || maxSize));
    const width = Math.max(1, Math.round((img.width || maxSize) * scale));
    const height = Math.max(1, Math.round((img.height || maxSize) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;

    ctx.drawImage(img, 0, 0, width, height);
    const webp = canvas.toDataURL('image/webp', quality);
    return webp.startsWith('data:image/webp') ? webp : dataUrl;
  } catch {
    return dataUrl;
  }
}
