import jsPDF from "jspdf";
import html2canvas from "html2canvas";

export interface PdfExportOptions {
  /**
   * The HTML element to capture. Must already be appended to the DOM and laid
   * out (parked offscreen at e.g. `position:absolute; left:-100000px` is
   * fine). Caller is responsible for adding/removing it from the DOM.
   */
  element: HTMLElement;
  /** Output file name (must end with .pdf). */
  fileName: string;
  /**
   * Top page margin in millimetres. Defaults to 12mm — wide enough to look
   * like a printed report and to keep content from running off the top edge.
   */
  marginTopMm?: number;
  /**
   * Bottom page margin in millimetres. Defaults to 12mm. The page break is
   * placed so that no content is drawn into this strip, giving every page a
   * visible lower margin.
   */
  marginBottomMm?: number;
  /** html2canvas resolution multiplier. Default 1.5. */
  scale?: number;
}

/**
 * Render an HTML element to a multi-page A4 PDF.
 *
 * Two things this does that the naive html2canvas → jsPDF pipeline does NOT:
 *  1. **Real top + bottom margins.** The captured canvas is sliced into
 *     chunks sized to the *usable* page height (`pageHeight − margins`) and
 *     each chunk is placed with a `marginTopMm` Y offset, so every page has
 *     a visible blank strip at the top and bottom.
 *  2. **Smart page breaks.** Before cutting at the proposed pixel boundary
 *     we scan a few percent upward looking for a row of near-white pixels
 *     (i.e. a horizontal gap between paragraphs, list items, or table rows).
 *     If we find one, the cut moves there. This stops the page break from
 *     slicing through the middle of a line of text or a table row, which
 *     was the dominant cause of the "no lower margin" appearance — half a
 *     line of text was actually being chopped onto the next page.
 */
export async function exportHtmlToPdf(opts: PdfExportOptions): Promise<void> {
  const {
    element,
    fileName,
    marginTopMm = 12,
    marginBottomMm = 12,
    scale = 1.5,
  } = opts;

  // Wait one frame so the browser has laid the element out before we capture.
  await new Promise<void>((r) => requestAnimationFrame(() => r()));

  const canvas = await html2canvas(element, {
    scale,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    windowWidth: element.scrollWidth,
    windowHeight: element.scrollHeight,
  });

  if (canvas.width === 0 || canvas.height === 0) {
    throw new Error("Captured canvas is empty.");
  }

  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWmm = pdf.internal.pageSize.getWidth();
  const pageHmm = pdf.internal.pageSize.getHeight();
  const usableHmm = pageHmm - marginTopMm - marginBottomMm;
  if (usableHmm <= 0) {
    throw new Error("Page margins exceed page height.");
  }

  const pxPerMm = canvas.width / pageWmm;
  const usableHpx = Math.floor(usableHmm * pxPerMm);

  // Pre-load the source canvas pixels once. We use this to find clean
  // (near-white) horizontal gaps to break at.
  const sourceCtx = canvas.getContext("2d");
  let sourceData: Uint8ClampedArray | null = null;
  try {
    if (sourceCtx) {
      sourceData = sourceCtx.getImageData(0, 0, canvas.width, canvas.height).data;
    }
  } catch {
    // If the canvas is tainted (e.g. cross-origin image without CORS), fall
    // back to dumb fixed-height slicing rather than failing the export.
    sourceData = null;
  }

  /**
   * Returns true if every pixel in row `y` is near-white (R, G and B all
   * >= 245). We use a relaxed threshold so faint anti-aliasing doesn't
   * disqualify a perfectly good break point.
   */
  const isWhiteRow = (y: number): boolean => {
    if (!sourceData) return false;
    const rowStart = y * canvas.width * 4;
    for (let x = 0; x < canvas.width; x++) {
      const i = rowStart + x * 4;
      if (sourceData[i] < 245 || sourceData[i + 1] < 245 || sourceData[i + 2] < 245) {
        return false;
      }
    }
    return true;
  };

  /**
   * Find a clean break Y in the range [minY, targetY], scanning upward from
   * targetY. We refuse to break in the top 70% of the usable page (`minY`)
   * to keep page utilisation reasonable; if no white row is found in that
   * window we fall back to the original `targetY` (a hard cut).
   */
  const findBreak = (targetY: number, minY: number): number => {
    if (!sourceData) return targetY;
    const safeMin = Math.max(0, Math.min(minY, targetY));
    for (let y = targetY; y >= safeMin; y--) {
      if (isWhiteRow(y)) return y;
    }
    return targetY;
  };

  let yOffset = 0;
  let pageIndex = 0;
  while (yOffset < canvas.height) {
    const remaining = canvas.height - yOffset;
    let sliceHeight: number;

    if (remaining <= usableHpx) {
      sliceHeight = remaining;
    } else {
      const targetY = yOffset + usableHpx;
      // Don't move the break above 70% of usable height — keeps pages full.
      const minY = yOffset + Math.floor(usableHpx * 0.7);
      const breakY = findBreak(targetY, minY);
      sliceHeight = breakY - yOffset;
      if (sliceHeight <= 0) sliceHeight = usableHpx;
    }

    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = sliceHeight;
    const ctx = slice.getContext("2d");
    if (!ctx) throw new Error("Could not get 2D context for slice.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(
      canvas,
      0,
      yOffset,
      canvas.width,
      sliceHeight,
      0,
      0,
      canvas.width,
      sliceHeight,
    );

    const sliceData = slice.toDataURL("image/jpeg", 0.92);
    const sliceHmm = sliceHeight / pxPerMm;
    if (pageIndex > 0) pdf.addPage();
    // Place the slice inset by the top margin. Bottom margin is implicit:
    // because sliceHmm <= usableHmm and pageHmm = marginTopMm + usableHmm
    // + marginBottomMm, there's always at least marginBottomMm of blank
    // space below the slice.
    pdf.addImage(sliceData, "JPEG", 0, marginTopMm, pageWmm, sliceHmm);

    yOffset += sliceHeight;
    pageIndex++;
  }

  pdf.save(fileName);
}
