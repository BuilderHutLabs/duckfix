export type ImportErrorCode = 'encrypted' | 'wrongPassword' | 'corrupt' | 'unsupported';

export class ImportError extends Error {
  code: ImportErrorCode;
  /** The file it is about (a locked PDF asks for its password). */
  file?: File;

  constructor(code: ImportErrorCode, message: string = code, file?: File) {
    super(message);
    this.name = 'ImportError';
    this.code = code;
    this.file = file;
  }
}
