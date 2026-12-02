"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Button } from "@/components/ui/button";
import { loadPdfjs } from "@/components/ui/file-thumbnail";
import { useIcons } from "@/lib/icon-context";

const previewError = "PDF 预览加载失败。可下载文件后查看。";

function PdfPage({ document, page }: { document: PDFDocumentProxy; page: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    let visible = true;
    let render: RenderTask | undefined;
    void document.getPage(page).then(async (source) => {
      if (!visible) return;
      const natural = source.getViewport({ scale: 1 });
      const viewport = source.getViewport({ scale: Math.min(2, 1400 / Math.max(natural.width, natural.height)) });
      surface.width = Math.ceil(viewport.width);
      surface.height = Math.ceil(viewport.height);
      render = source.render({ canvas: surface, viewport });
      await render.promise;
      if (visible) setStatus("ready");
    }).catch(() => { if (visible) setStatus("error"); });
    return () => { visible = false; render?.cancel(); };
  }, [document, page]);

  return <div className="grid min-h-0 flex-1 place-items-start justify-items-center overflow-auto rounded-lg bg-surface-raised p-3">
    {status !== "ready" && <p className="self-center text-body text-fg-muted" role={status === "error" ? "alert" : "status"}>
      {status === "error" ? previewError : "正在渲染 PDF 页面…"}
    </p>}
    <canvas ref={canvas} hidden={status !== "ready"} role="img" aria-label={`PDF 第 ${page} 页`} className="h-auto max-w-full border border-border" />
  </div>;
}

export function WorksFilePdf({ file }: { file: File }) {
  const { "chevron-left": Back, "chevron-right": Next } = useIcons();
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [error, setError] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let visible = true;
    let load: PDFDocumentLoadingTask | undefined;
    void Promise.all([loadPdfjs(), file.arrayBuffer()]).then(async ([pdf, data]) => {
      if (!visible) return;
      pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).href;
      load = pdf.getDocument({ data, enableXfa: false, useSystemFonts: true });
      const resource = await load.promise;
      if (visible) setDocument(resource);
    }).catch(() => { if (visible) setError(true); });
    return () => { visible = false; void load?.destroy().catch(() => {}); };
  }, [file]);

  if (!document) return <p role={error ? "alert" : "status"} className="text-body text-fg-muted">{error ? previewError : "正在加载 PDF…"}</p>;
  return <div className="flex min-h-0 flex-1 flex-col gap-2">
    <div className="flex shrink-0 items-center justify-center gap-3" aria-label="PDF 页码">
      <Button variant="tertiary" size="xs" iconOnly aria-label="上一页" disabled={page === 1} onClick={() => setPage(page - 1)}><Back aria-hidden /></Button>
      <span className="text-label text-fg-muted" aria-live="polite">第 {page} 页 / 共 {document.numPages} 页</span>
      <Button variant="tertiary" size="xs" iconOnly aria-label="下一页" disabled={page === document.numPages} onClick={() => setPage(page + 1)}><Next aria-hidden /></Button>
    </div>
    <PdfPage key={page} document={document} page={page} />
  </div>;
}
