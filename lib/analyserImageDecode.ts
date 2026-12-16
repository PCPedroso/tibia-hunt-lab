/**
 * Decodificação de imagem no navegador para o leitor de prints (ADR-11).
 * Tudo local: o arquivo nunca é enviado a servidor; vira pixels RGBA em memória e é descartado.
 */
import type { PixelImage } from '@/lib/analyserImage';

export const MAX_PRINT_BYTES = 25 * 1024 * 1024;
export const MAX_PRINT_PIXELS = 40_000_000;

export type PrintDecodeErrorCode = 'not_png' | 'too_large' | 'decode_failed';

export class PrintDecodeError extends Error {
  readonly code: PrintDecodeErrorCode;
  constructor(code: PrintDecodeErrorCode, message: string) {
    super(message);
    this.name = 'PrintDecodeError';
    this.code = code;
  }
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function hasPngSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b);
}

/**
 * Decodifica um PNG em pixels RGBA. Rejeita outros formatos: JPEG/WebP destroem a fonte bitmap
 * dos painéis e a leitura exata deixaria de ser confiável.
 */
export async function decodePrintBlob(blob: Blob): Promise<PixelImage> {
  if (blob.size > MAX_PRINT_BYTES) {
    throw new PrintDecodeError('too_large', 'Arquivo grande demais.');
  }
  const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  if (!hasPngSignature(head)) {
    throw new PrintDecodeError('not_png', 'O arquivo não é um PNG.');
  }
  try {
    const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    try {
      if (bitmap.width * bitmap.height > MAX_PRINT_PIXELS) {
        throw new PrintDecodeError('too_large', 'Imagem grande demais.');
      }
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new PrintDecodeError('decode_failed', 'Canvas indisponível.');
      ctx.drawImage(bitmap, 0, 0);
      const { width, height, data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      return { width, height, data };
    } finally {
      bitmap.close();
    }
  } catch (err) {
    if (err instanceof PrintDecodeError) throw err;
    throw new PrintDecodeError('decode_failed', 'Não foi possível decodificar a imagem.');
  }
}
