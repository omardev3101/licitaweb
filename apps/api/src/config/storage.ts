export interface StorageConfig {
  endpoint: string;
  accessKey: string;
  secretKey: string;
  bucket: string;
}

export const storageConfig: StorageConfig = {
  endpoint: process.env.STORAGE_ENDPOINT || 'http://187.45.255.59:9000',
  accessKey: process.env.STORAGE_ACCESS_KEY || 'minioadmin',
  secretKey: process.env.STORAGE_SECRET_KEY || 'Omar3101@',
  bucket: process.env.STORAGE_BUCKET || 'licitaweb-docs',
};
