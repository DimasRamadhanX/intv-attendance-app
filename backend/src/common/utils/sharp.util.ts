import * as sharpModule from 'sharp';

// sharp hanya menyediakan default export ESM; interop CJS tanpa esModuleInterop.
export const sharp = sharpModule as unknown as typeof import('sharp').default;
