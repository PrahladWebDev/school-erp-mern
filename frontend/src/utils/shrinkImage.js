// Phone photos are 3 to 8 MB. They are made smaller in the browser before the
// upload, so they are quick to send and never too large for the server.
const SMALL = 300 * 1024;
const LIMIT = 900 * 1024; // Nginx refuses more than 1 MB unless it is told otherwise

const open = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not an image')); };
  img.src = url;
});

const draw = (img, side, type, quality) => new Promise(resolve => {
  const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  canvas.toBlob(resolve, type, quality);
});

export const shrinkImage = async (file, side) => {
  // WebP is always changed: the PDFs can print only JPG and PNG
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || (file.size <= SMALL && file.type !== 'image/webp')) return file;
  try {
    const img = await open(file);
    // A PNG stays a PNG while it is small enough, so a logo keeps its clear background
    const tries = [...(file.type !== 'image/jpeg' ? [[side, 'image/png']] : []), [side, 'image/jpeg', 0.88], [side, 'image/jpeg', 0.7], [side / 2, 'image/jpeg', 0.7]];
    for (const [size, type, quality] of tries) {
      const blob = await draw(img, size, type, quality);
      if (blob && blob.size <= LIMIT) return new File([blob], file.name.replace(/\.\w+$/, '') + (type === 'image/png' ? '.png' : '.jpg'), { type });
    }
  } catch { /* the browser cannot read it: the server decides */ }
  return file;
};

// Every image inside a form that is about to be sent
export const shrinkForm = async (form) => {
  const out = new FormData();
  for (const [key, value] of form.entries()) {
    out.append(key, value instanceof File ? await shrinkImage(value, /photo|logo/.test(key) ? 800 : 2000) : value);
  }
  return out;
};
