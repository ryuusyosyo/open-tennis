import { toPng } from 'html-to-image';

export function buildExportFilename(
  title: string,
  suffix: string,
  ext: 'png' | 'json'
): string {
  const sanitizedTitle = (title || '网球排表')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const sanitizedSuffix = suffix
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = sanitizedSuffix ? `${sanitizedTitle}-${sanitizedSuffix}` : sanitizedTitle;
  return `${base || 'open-tennis'}.${ext}`;
}

export async function exportElementToPngDataUrl(element: HTMLElement): Promise<string> {
  if (!element) {
    throw new Error('导出容器未就绪，请稍后重试');
  }

  try {
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      await document.fonts.ready.catch(() => undefined);
    }

    const dataUrl = await toPng(element, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
    });

    if (!dataUrl || !dataUrl.startsWith('data:image/png')) {
      throw new Error('图片渲染返回数据异常');
    }

    return dataUrl;
  } catch (error) {
    const detail = error instanceof Error ? error.message : '未知渲染错误';
    throw new Error(`生成高清图片失败：${detail}`);
  }
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  try {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '浏览器拦截了下载';
    throw new Error(`触发下载失败：${detail}，请长按下方预览图手动保存`);
  }
}
