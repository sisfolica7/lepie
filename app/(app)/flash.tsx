export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (error) return <div className="notice error" role="alert">{error}</div>;
  if (ok) return <div className="notice" role="status">{ok}</div>;
  return null;
}

export type FlashParams = Promise<{ ok?: string; error?: string; [k: string]: string | undefined }>;
