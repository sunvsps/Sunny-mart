import type { FastifyRequest } from 'fastify';
import { badRequest } from './errors.js';
import { MAX_UPLOAD_BYTES, imageExt } from './storage.js';

/** Reads one image file plus text fields from a multipart request. */
export async function readImageUpload(req: FastifyRequest, opts: { required?: boolean } = {}) {
  const fields: Record<string, string> = {};
  let file: { data: Buffer; ext: string } | null = null;
  for await (const part of req.parts({ limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } })) {
    if (part.type === 'file') {
      const ext = imageExt(part.mimetype);
      const data = await part.toBuffer();
      if (part.file.truncated) throw badRequest('file_too_large', 'รูปใหญ่เกินไป (ไม่เกิน 8 MB)');
      if (!ext) throw badRequest('bad_file', 'รองรับเฉพาะรูป JPG, PNG, WEBP หรือ HEIC');
      file = { data, ext };
    } else {
      fields[part.fieldname] = String(part.value);
    }
  }
  if (opts.required !== false && !file) throw badRequest('photo_required', 'กรุณาถ่ายหรือเลือกรูป');
  return { file, fields };
}
