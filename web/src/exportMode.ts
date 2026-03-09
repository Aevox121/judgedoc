/**
 * Export mode detection and data access.
 * When the HTML is generated for export, the server injects:
 *   window.__EXPORT_DATA__   = { ...review data... }
 *   window.__EXPORT_IMAGES__ = { "image_001.jpeg": "data:image/jpeg;base64,..." }
 */

declare global {
  interface Window {
    __EXPORT_DATA__?: any;
    __EXPORT_IMAGES__?: Record<string, string>;
  }
}

export const isExportMode = (): boolean => !!window.__EXPORT_DATA__;

export const getExportData = () => window.__EXPORT_DATA__ ?? null;

export const getExportImageUrl = (filename: string): string | null =>
  window.__EXPORT_IMAGES__?.[filename] ?? null;
