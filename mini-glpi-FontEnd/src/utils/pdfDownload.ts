import {UserFacingError} from './apiErrors';
interface HtmlPdfOptions {
  html: string;
  fileName: string;
  orientation?: 'portrait' | 'landscape';
  viewportWidth?: number;
}

interface SavedPdf {
  fileName: string;
  path: string;
}

const waitForImages = async (document: Document) => {
  const images = Array.from(document.images);
  await Promise.all(images.map((image) => {
    if (image.complete) return Promise.resolve();
    return new Promise<void>((resolve) => {
      image.addEventListener('load', () => resolve(), { once: true });
      image.addEventListener('error', () => resolve(), { once: true });
    });
  }));
};

const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result ?? '').split(',', 2)[1] ?? '');
  reader.onerror = () => reject(reader.error ?? new UserFacingError('Nao foi possivel preparar o PDF.'));
  reader.readAsDataURL(blob);
});

const downloadPdfInCurrentComputer = (blob: Blob, fileName: string): SavedPdf => {
  const safeFileName = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = safeFileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
  return { fileName: safeFileName, path: `Downloads\\${safeFileName}` };
};

const savePdfInDownloads = async (blob: Blob, fileName: string): Promise<SavedPdf> => {
  const isServerDesktop = ['127.0.0.1', 'localhost', '::1'].includes(window.location.hostname.toLowerCase());
  if (!isServerDesktop) {
    return downloadPdfInCurrentComputer(blob, fileName);
  }

  const contentBase64 = await blobToBase64(blob);
  const response = await fetch('/api/desktop/save-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName, contentBase64 })
  });
  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result?.error || 'Nao foi possivel salvar o PDF na pasta Downloads.');
  }

  return result as SavedPdf;
};

export const generateAndSaveHtmlPdf = async ({
  html,
  fileName,
  orientation = 'landscape',
  viewportWidth = 1120
}: HtmlPdfOptions): Promise<SavedPdf> => {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf')
  ]);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-100000px';
  iframe.style.top = '0';
  iframe.style.width = `${viewportWidth}px`;
  iframe.style.height = '1200px';
  iframe.style.border = '0';

  try {
    const loaded = new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new UserFacingError('Tempo esgotado ao montar o relatorio.')), 15000);
      iframe.onload = () => {
        window.clearTimeout(timeout);
        resolve();
      };
    });

    iframe.srcdoc = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    document.body.appendChild(iframe);
    await loaded;

    const reportDocument = iframe.contentDocument;
    if (!reportDocument?.body) {
      throw new UserFacingError('Nao foi possivel montar o relatorio para o PDF.');
    }

    if ('fonts' in reportDocument) {
      await reportDocument.fonts.ready;
    }
    await waitForImages(reportDocument);

    const reportHeight = Math.max(
      reportDocument.body.scrollHeight,
      reportDocument.documentElement.scrollHeight,
      600
    );
    iframe.style.height = `${reportHeight + 20}px`;

    const canvas = await html2canvas(reportDocument.body, {
      backgroundColor: '#ffffff',
      scale: 1.35,
      useCORS: true,
      logging: false,
      windowWidth: viewportWidth,
      windowHeight: reportHeight
    });

    const pdf = new jsPDF({ orientation, unit: 'mm', format: 'a4', compress: true });
    const margin = 7;
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const usableWidth = pageWidth - (margin * 2);
    const usableHeight = pageHeight - (margin * 2);
    const pageHeightPixels = Math.max(1, Math.floor((usableHeight * canvas.width) / usableWidth));

    for (let offset = 0, page = 0; offset < canvas.height; offset += pageHeightPixels, page += 1) {
      if (page > 0) pdf.addPage();
      const sliceHeight = Math.min(pageHeightPixels, canvas.height - offset);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeight;
      const context = pageCanvas.getContext('2d');
      if (!context) throw new UserFacingError('Nao foi possivel renderizar uma pagina do PDF.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      context.drawImage(canvas, 0, offset, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
      const renderedHeight = (sliceHeight * usableWidth) / canvas.width;
      pdf.addImage(pageCanvas.toDataURL('image/jpeg', 0.9), 'JPEG', margin, margin, usableWidth, renderedHeight, undefined, 'FAST');
    }

    return await savePdfInDownloads(pdf.output('blob'), fileName);
  } finally {
    iframe.remove();
  }
};
