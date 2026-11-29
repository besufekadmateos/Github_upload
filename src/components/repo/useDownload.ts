import { useCallback, useState } from 'react';
import { downloadRepositoryZip, downloadSingleFile } from '../../services/downloadService';

export type DownloadState = { busy: boolean; label: string; progress: number; message: string; error: string };
const IDLE: DownloadState = { busy: false, label: '', progress: 0, message: '', error: '' };

/** Shared download state for a repository screen: one download at a time, with progress and result text. */
export function useRepoDownload(token: string | null, owner: string, name: string) {
  const [state, setState] = useState<DownloadState>(IDLE);

  const run = useCallback(async (label: string, job: (onProgress: (f: number) => void) => Promise<{ fileName: string; folderName: string }>) => {
    setState({ ...IDLE, busy: true, label });
    try {
      const saved = await job((fraction) => setState((s) => ({ ...s, progress: fraction })));
      setState({ ...IDLE, message: `Saved ${saved.fileName} to “${saved.folderName}”.` });
    } catch (e) {
      setState({ ...IDLE, error: e instanceof Error ? e.message : 'Download failed.' });
    }
  }, []);

  const downloadZip = useCallback((ref: string) => {
    if (!token) return;
    void run(`Downloading ${name} (${ref})…`, (p) => downloadRepositoryZip(token, owner, name, ref, p));
  }, [token, owner, name, run]);

  const downloadFile = useCallback((url: string, fileName: string) => {
    void run(`Downloading ${fileName}…`, (p) => downloadSingleFile(url, fileName, p));
  }, [run]);

  const dismiss = useCallback(() => setState(IDLE), []);
  return { state, downloadZip, downloadFile, dismiss };
}
