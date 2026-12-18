import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

/**
 * File storage. Local disk for dev and the pilot; swap for an S3-compatible bucket
 * (Cloudflare R2 / Supabase Storage) by implementing the same interface.
 * - public/  menu, shop and listing photos (anyone can view)
 * - private/ delivery photos (buyer, seller and admin only)
 * - secure/  payment slips, AES-256-GCM encrypted at rest, kept 3 months
 */
export interface Storage {
  put(area: 'public' | 'private' | 'secure', ext: string, data: Buffer): Promise<string>;
  get(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
  /** Every stored file under `public/`, with when it was written (used to sweep unused photos). */
  listPublic(): AsyncIterable<StoredFile>;
}

export type StoredFile = { key: string; modifiedAt: Date };

export class LocalStorage implements Storage {
  constructor(private readonly root: string) {}

  private path(key: string) {
    const p = normalize(join(this.root, key));
    if (!p.startsWith(normalize(this.root))) throw new Error('bad key');
    return p;
  }

  async put(area: 'public' | 'private' | 'secure', ext: string, data: Buffer) {
    const key = `${area}/${randomUUID()}.${ext}`;
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data);
    return key;
  }

  async get(key: string) {
    try {
      return await readFile(this.path(key));
    } catch {
      return null;
    }
  }

  async remove(key: string) {
    await rm(this.path(key), { force: true });
  }

  async *listPublic() {
    const names = await readdir(this.path('public')).catch(() => [] as string[]);
    for (const name of names) {
      const info = await stat(this.path(`public/${name}`)).catch(() => null);
      if (info?.isFile()) yield { key: `public/${name}`, modifiedAt: info.mtime };
    }
  }
}

/** Cloudflare R2 storage through its S3-compatible API. */
export class R2Storage implements Storage {
  private readonly client: S3Client;
  constructor(private readonly bucket: string, endpoint: string, accessKeyId: string, secretAccessKey: string) {
    this.client = new S3Client({ region: 'auto', endpoint, credentials: { accessKeyId, secretAccessKey } });
  }
  async put(area: 'public' | 'private' | 'secure', ext: string, data: Buffer) {
    const key = `${area}/${randomUUID()}.${ext}`;
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: MIME_BY_EXT[ext] ?? 'application/octet-stream' }));
    return key;
  }
  async get(key: string) {
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return result.Body ? Buffer.from(await result.Body.transformToByteArray()) : null;
    } catch {
      return null;
    }
  }
  async remove(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
  async *listPublic() {
    let token: string | undefined;
    do {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: 'public/', ContinuationToken: token }));
      for (const item of page.Contents ?? []) if (item.Key && item.LastModified) yield { key: item.Key, modifiedAt: item.LastModified };
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
  }
}

/** In-memory storage for tests. */
export class MemoryStorage implements Storage {
  files = new Map<string, Buffer>();
  modified = new Map<string, Date>();
  async put(area: 'public' | 'private' | 'secure', ext: string, data: Buffer) {
    const key = `${area}/${randomUUID()}.${ext}`;
    this.files.set(key, data);
    this.modified.set(key, new Date());
    return key;
  }
  async get(key: string) {
    return this.files.get(key) ?? null;
  }
  async remove(key: string) {
    this.files.delete(key);
    this.modified.delete(key);
  }
  async *listPublic() {
    for (const key of [...this.files.keys()]) if (key.startsWith('public/')) yield { key, modifiedAt: this.modified.get(key) ?? new Date() };
  }
}

const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
export const imageExt = (mime: string) => IMAGE_TYPES[mime] ?? null;
export const MIME_BY_EXT: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', enc: 'application/octet-stream' };
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
