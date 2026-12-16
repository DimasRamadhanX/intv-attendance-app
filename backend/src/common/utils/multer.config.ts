import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { memoryStorage } from 'multer';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { sharp } from './sharp.util';

export const UPLOAD_DIR = join(__dirname, '..', '..', '..', 'uploads');
export const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // Maksimal 5 MB (PRD)

export const imageUploadOptions = {
  storage: memoryStorage(),
  fileFilter: (
    _req: unknown,
    file: Express.Multer.File,
    callback: (error: Error | null, acceptFile: boolean) => void,
  ) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      callback(
        new BadRequestException('Format file harus berupa JPG, JPEG, PNG, atau WEBP'),
        false,
      );
      return;
    }
    callback(null, true);
  },
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
};

export interface ProcessedImageResult {
  filename: string;
  filePath: string;
  urlPath: string;
  sizeBytes: number;
}

@Injectable()
export class SanitizeAndCompressImagePipe
  implements PipeTransform<Express.Multer.File | undefined, Promise<ProcessedImageResult>>
{
  async transform(file: Express.Multer.File | undefined): Promise<ProcessedImageResult> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('File gambar wajib diunggah');
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('Ukuran file maksimal 5 MB');
    }

    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Format file harus berupa JPG, JPEG, PNG, atau WEBP');
    }

    if (!existsSync(UPLOAD_DIR)) {
      mkdirSync(UPLOAD_DIR, { recursive: true });
    }

    // Sanitasi: decode ulang piksel, buang metadata/EXIF & payload non-gambar,
    let processedBuffer: Buffer;
    try {
      processedBuffer = await sharp(file.buffer, {
        failOn: 'error',
        limitInputPixels: 25_000_000, // Cegah decompression bomb
      })
        .rotate()
        .resize({
          width: 1280,
          height: 1280,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({
          quality: 75,
          mozjpeg: true,
        })
        .toBuffer();
    } catch {
      throw new BadRequestException('File gambar rusak atau tidak valid setelah sanitasi');
    }

    // Jika hasil kompresi masih melebihi 5 MB, turunkan kualitas bertahap
    let quality = 60;
    while (processedBuffer.length > MAX_FILE_SIZE_BYTES && quality >= 35) {
      processedBuffer = await sharp(processedBuffer)
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      quality -= 10;
    }

    if (processedBuffer.length > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('Ukuran gambar tetap melebihi batas maksimal 5 MB setelah kompresi');
    }

    const safeFilename = `sanitized-${Date.now()}-${Math.round(Math.random() * 1e9)}.jpg`;
    const filePath = join(UPLOAD_DIR, safeFilename);

    writeFileSync(filePath, processedBuffer);

    return {
      filename: safeFilename,
      filePath,
      urlPath: `/uploads/${safeFilename}`,
      sizeBytes: processedBuffer.length,
    };
  }
}