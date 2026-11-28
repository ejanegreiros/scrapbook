// Miniaturas da galeria (4:5). Recorte centralizado por padrão, ou em volta do ponto
// escolhido pelo admin (focus: { x, y } de 0 a 1, relativo à imagem original).
// Usado pelo server.js e por scripts/generate-thumbs.js.
const sharp = require('sharp');
const { PutObjectCommand } = require('@aws-sdk/client-s3');

const WIDTH = 640;
const HEIGHT = 800;
const THUMB_VERSION = 2; // aumente se mudar a forma de recortar, para refazer as miniaturas
const CENTER = { x: 0.5, y: 0.5 };

const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

/** Área 4:5 (em pixels) o mais próxima possível do ponto de foco, sem sair da imagem. */
function cropArea(width, height, focus = CENTER) {
  const ratio = WIDTH / HEIGHT;
  const w = width / height > ratio ? Math.max(1, Math.round(height * ratio)) : width;
  const h = width / height > ratio ? height : Math.min(height, Math.max(1, Math.round(width / ratio)));
  return {
    left: clamp(Math.round(focus.x * width - w / 2), 0, width - w),
    top: clamp(Math.round(focus.y * height - h / 2), 0, height - h),
    width: w,
    height: h,
  };
}

async function makeThumb(buffer, focus) {
  const { width, height } = await sharp(buffer, { failOn: 'none' }).metadata();
  return sharp(buffer, { failOn: 'none' })
    .extract(cropArea(width, height, focus || CENTER))
    .resize(WIDTH, HEIGHT)
    .webp({ quality: 78 })
    .toBuffer();
}

/**
 * Gera e envia a miniatura. Cada versão usa um endereço novo, porque o navegador
 * guarda as imagens por 1 ano (sobrescrever o mesmo arquivo não apareceria).
 * Retorna os campos a gravar no documento da foto.
 */
async function storeThumb({ s3, bucket, publicUrl, key, buffer, focus }) {
  const stamp = Date.now().toString(36);
  const thumbKey = `thumbs/${stamp}/${key}`;
  await s3.send(new PutObjectCommand({
    Bucket: bucket,
    Key: thumbKey,
    Body: await makeThumb(buffer, focus),
    ContentType: 'image/webp',
    CacheControl: 'public, max-age=31536000, immutable',
  }));
  return {
    thumbKey,
    thumbUrl: `${publicUrl}/thumbs/${stamp}/${encodeURIComponent(key)}`,
    thumbVersion: THUMB_VERSION,
    focus: focus || null,
  };
}

/** Chave da miniatura atual de um documento (as antigas ficavam em thumbs/<key>). */
const thumbKeyOf = doc => doc.thumbKey || `thumbs/${doc.key}`;

module.exports = { THUMB_VERSION, cropArea, makeThumb, storeThumb, thumbKeyOf };
