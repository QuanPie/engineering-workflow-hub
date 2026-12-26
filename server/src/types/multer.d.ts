declare module "multer" {
  import type { Request, RequestHandler } from "express";

  interface File {
    fieldname: string;
    originalname: string;
    encoding: string;
    mimetype: string;
    size: number;
    destination: string;
    filename: string;
    path: string;
    buffer: Buffer;
  }

  interface DiskStorageOptions {
    destination?:
      | string
      | ((
          req: Request,
          file: File,
          callback: (error: Error | null, destination: string) => void,
        ) => void);
    filename?: (
      req: Request,
      file: File,
      callback: (error: Error | null, filename: string) => void,
    ) => void;
  }

  interface StorageEngine {
    _handleFile(
      req: Request,
      file: File,
      callback: (error?: unknown, info?: Partial<File>) => void,
    ): void;
    _removeFile(req: Request, file: File, callback: (error: Error | null) => void): void;
  }

  interface Options {
    storage?: StorageEngine;
    limits?: {
      fileSize?: number;
      files?: number;
    };
  }

  interface Multer {
    single(fieldName: string): RequestHandler;
    array(fieldName: string, maxCount?: number): RequestHandler;
    fields(fields: ReadonlyArray<{ name: string; maxCount?: number }>): RequestHandler;
  }

  function multer(options?: Options): Multer;
  namespace multer {
    function diskStorage(options: DiskStorageOptions): StorageEngine;
    function memoryStorage(): StorageEngine;
  }
  export = multer;
}
