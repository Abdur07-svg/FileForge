/**
 * CARDCRAFT Document Detector for FileForge PVC Card Maker
 * Intelligent in-browser detection of PAN, Aadhaar, and Voter ID cards.
 * Combines OpenCV edge-detection with fallback heuristic scanning.
 * 100% Client-side processing. Zero cloud calls.
 */
window.CardCraftDetector = (function () {
  'use strict';

  const CR80_ASPECT_RATIO = 85.60 / 53.98; // 1.58577

  function isOpenCVReady() {
    return typeof window.cv !== 'undefined' && typeof window.cv.Mat === 'function';
  }

  function getExpectedRegion(docType, pageHeight) {
    if (docType === 'voter') {
      // e-EPIC / Voter ID cards are located in the UPPER portion
      return {
        name: 'top',
        minY: Math.round(pageHeight * 0.02),
        maxY: Math.round(pageHeight * 0.52),
        idealCenterY: Math.round(pageHeight * 0.22)
      };
    } else if (docType === 'pan' || docType === 'aadhaar') {
      // e-PAN and e-Aadhaar cards are located in the LOWER portion
      return {
        name: 'bottom',
        minY: Math.round(pageHeight * 0.48),
        maxY: Math.round(pageHeight * 0.98),
        idealCenterY: Math.round(pageHeight * 0.76)
      };
    }

    return {
      name: 'full',
      minY: 0,
      maxY: pageHeight,
      idealCenterY: Math.round(pageHeight * 0.5)
    };
  }

  function hasCardContent(ctx, x, y, w, h) {
    if (!ctx) return false;
    try {
      const sampleW = Math.max(10, Math.min(80, Math.round(w * 0.4)));
      const sampleH = Math.max(10, Math.min(80, Math.round(h * 0.4)));
      const sx = Math.max(0, Math.round(x + w * 0.3));
      const sy = Math.max(0, Math.round(y + h * 0.3));
      const imgData = ctx.getImageData(sx, sy, sampleW, sampleH).data;
      let nonWhiteCount = 0;
      let sumLum = 0;
      const totalPixels = sampleW * sampleH;

      for (let i = 0; i < imgData.length; i += 4) {
        const r = imgData[i];
        const g = imgData[i + 1];
        const b = imgData[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        sumLum += lum;
        if (r < 235 || g < 235 || b < 235) {
          nonWhiteCount++;
        }
      }

      const meanLum = sumLum / totalPixels;
      let variance = 0;
      for (let i = 0; i < imgData.length; i += 4) {
        const lum = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
        variance += (lum - meanLum) * (lum - meanLum);
      }
      variance /= totalPixels;
      const stdDev = Math.sqrt(variance);

      return nonWhiteCount > totalPixels * 0.08 || stdDev > 12;
    } catch (e) {
      return true;
    }
  }

  function applySafetyMargin(box, imgW, imgH, marginPx = 4) {
    const x = Math.max(0, box.x - marginPx);
    const y = Math.max(0, box.y - marginPx);
    const w = Math.min(imgW - x, box.width + marginPx * 2);
    const h = Math.min(imgH - y, box.height + marginPx * 2);
    return {
      x,
      y,
      width: w,
      height: h,
      label: box.label || 'Card'
    };
  }

  async function detectCard(sourceCanvas, docType = 'auto') {
    if (!sourceCanvas || sourceCanvas.width === 0 || sourceCanvas.height === 0) {
      return {
        success: false,
        boxes: [],
        confidence: 0,
        message: 'Empty or invalid canvas provided'
      };
    }

    const W = sourceCanvas.width;
    const H = sourceCanvas.height;

    const pageAspectRatio = W / H;
    const isAlreadyCardSized =
      Math.abs(pageAspectRatio - CR80_ASPECT_RATIO) < 0.10 ||
      Math.abs(1 / pageAspectRatio - CR80_ASPECT_RATIO) < 0.10;

    if (isAlreadyCardSized) {
      return {
        success: true,
        boxes: [{
          x: Math.round(W * 0.02),
          y: Math.round(H * 0.02),
          width: Math.round(W * 0.96),
          height: Math.round(H * 0.96),
          label: 'Single Card'
        }],
        confidence: 0.95,
        method: 'pre-cropped-card',
        message: 'Document already matches card aspect ratio. Selected full card area.'
      };
    }

    // Try OpenCV edge detection first if loaded
    if (isOpenCVReady()) {
      try {
        const cvResult = runOpenCVDetection(sourceCanvas, docType);
        if (cvResult && cvResult.success) {
          if (cvResult.boxes.length >= 2) {
            cvResult.boxes = cvResult.boxes.map(b => applySafetyMargin(b, W, H, 6));
            return cvResult;
          }

          const heuristic = runHeuristicDetection(sourceCanvas, docType);
          if (heuristic && heuristic.success && heuristic.boxes.length >= 2) {
            heuristic.boxes = heuristic.boxes.map(b => applySafetyMargin(b, W, H, 6));
            return heuristic;
          }

          const b1 = cvResult.boxes[0];
          b1.label = 'Front Side';
          cvResult.boxes = [applySafetyMargin(b1, W, H, 6)];
          return cvResult;
        }
      } catch (err) {
        console.warn('OpenCV detection encountered an error, falling back to heuristic engine:', err);
      }
    }

    // Run heuristic border & region detection
    const heuristicResult = runHeuristicDetection(sourceCanvas, docType);
    if (heuristicResult && heuristicResult.success) {
      heuristicResult.boxes = heuristicResult.boxes.map(b => applySafetyMargin(b, W, H, 6));
      return heuristicResult;
    }

    // Fallback: full page search if specific region had no result
    const fullPageResult = runHeuristicDetection(sourceCanvas, 'auto');
    if (fullPageResult && fullPageResult.boxes.length > 0) {
      fullPageResult.boxes = fullPageResult.boxes.map(b => applySafetyMargin(b, W, H, 6));
      return fullPageResult;
    }

    return heuristicResult;
  }

  function runOpenCVDetection(canvas, docType) {
    const W = canvas.width;
    const H = canvas.height;
    const totalArea = W * H;
    const expectedRegion = getExpectedRegion(docType, H);

    const maxDim = 1200;
    const scale = Math.min(1.0, maxDim / Math.max(W, H));
    const sw = Math.round(W * scale);
    const sh = Math.round(H * scale);

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = sw;
    tempCanvas.height = sh;
    const tCtx = tempCanvas.getContext('2d');
    tCtx.drawImage(canvas, 0, 0, sw, sh);

    const cv = window.cv;
    let src = cv.imread(tempCanvas);
    let gray = new cv.Mat();
    let blur = new cv.Mat();
    let edges = new cv.Mat();
    let dilated = new cv.Mat();
    let contours = new cv.MatVector();
    let hierarchy = new cv.Mat();

    try {
      cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY, 0);
      cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);
      cv.Canny(blur, edges, 50, 150);

      let kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
      cv.dilate(edges, dilated, kernel);
      kernel.delete();

      cv.findContours(dilated, contours, hierarchy, cv.RETR_TREE, cv.CHAIN_APPROX_SIMPLE);

      const candidateBoxes = [];

      for (let i = 0; i < contours.size(); ++i) {
        let cnt = contours.get(i);
        let area = cv.contourArea(cnt);

        if (area < totalArea * scale * scale * 0.025 || area > totalArea * scale * scale * 0.8) {
          cnt.delete();
          continue;
        }

        let rect = cv.boundingRect(cnt);
        let rw = rect.width / scale;
        let rh = rect.height / scale;
        let rx = rect.x / scale;
        let ry = rect.y / scale;
        let ar = rw / rh;

        const arDiff = Math.abs(ar - CR80_ASPECT_RATIO);
        if (arDiff < 0.38 && rw > W * 0.22) {
          let score = 1.0 - arDiff;

          if (expectedRegion.name === 'top') {
            if (ry >= expectedRegion.minY && (ry + rh) <= expectedRegion.maxY + H * 0.08) {
              score += 0.5;
            } else {
              score -= 0.4;
            }
          } else if (expectedRegion.name === 'bottom') {
            if (ry >= expectedRegion.minY - H * 0.08) {
              score += 0.5;
            } else {
              score -= 0.4;
            }
          }

          // Verify candidate actually has non-blank card content
          if (hasCardContent(tCtx, rect.x, rect.y, rect.width, rect.height)) {
            candidateBoxes.push({
              x: Math.round(rx),
              y: Math.round(ry),
              width: Math.round(rw),
              height: Math.round(rh),
              score: score,
              label: 'Detected Card'
            });
          }
        }
        cnt.delete();
      }

      candidateBoxes.sort((a, b) => b.score - a.score);

      if (candidateBoxes.length > 0 && candidateBoxes[0].score >= 0.70) {
        const best = candidateBoxes[0];

        if ((docType === 'pan' || docType === 'aadhaar' || docType === 'voter') && candidateBoxes.length >= 2) {
          const second = candidateBoxes[1];
          const isSideBySide = Math.abs(best.y - second.y) < H * 0.12 &&
                               Math.abs(best.x - second.x) > best.width * 0.70 &&
                               Math.abs(best.width - second.width) < best.width * 0.35 &&
                               Math.abs(best.height - second.height) < best.height * 0.35 &&
                               second.score >= 0.70;
          if (isSideBySide) {
            const leftCard = best.x < second.x ? best : second;
            const rightCard = best.x < second.x ? second : best;
            leftCard.label = 'Front Side';
            rightCard.label = 'Back Side';
            return {
              success: true,
              boxes: [leftCard, rightCard],
              confidence: 0.94,
              method: `opencv-dual-${expectedRegion.name}`,
              message: `Detected both Front and Back card boundaries in ${expectedRegion.name.toUpperCase()} region.`
            };
          }
        }

        return {
          success: true,
          boxes: [best],
          confidence: Math.min(0.96, best.score),
          method: `opencv-${expectedRegion.name}`,
          message: `Card boundary identified in expected ${expectedRegion.name.toUpperCase()} region.`
        };
      }
    } finally {
      src.delete();
      gray.delete();
      blur.delete();
      edges.delete();
      dilated.delete();
      contours.delete();
      hierarchy.delete();
    }

    return null;
  }

  function runHeuristicDetection(canvas, docType) {
    const W = canvas.width;
    const H = canvas.height;
    const ctx = canvas.getContext('2d');

    if (docType === 'pan') {
      // e-PAN: Lower portion
      const cardW = Math.round(W * 0.44);
      const cardH = Math.round(cardW / CR80_ASPECT_RATIO);
      let cardY = Math.round(H * 0.68);
      const frontX = Math.round(W * 0.05);
      const backX = Math.round(W * 0.51);

      const scanStartY = Math.round(H * 0.50);
      const scanEndY = Math.round(H * 0.88);
      const sampleX = Math.round(frontX + cardW * 0.5);

      try {
        const colData = ctx.getImageData(sampleX - 6, scanStartY, 12, scanEndY - scanStartY).data;
        let bestBorderY = -1;
        let maxGradient = 0;

        for (let y = 1; y < (scanEndY - scanStartY) - 1; y++) {
          const idxPrev = ((y - 1) * 12 + 6) * 4;
          const idxCurr = (y * 12 + 6) * 4;
          const lumPrev = colData[idxPrev] * 0.299 + colData[idxPrev + 1] * 0.587 + colData[idxPrev + 2] * 0.114;
          const lumCurr = colData[idxCurr] * 0.299 + colData[idxCurr + 1] * 0.587 + colData[idxCurr + 2] * 0.114;
          const grad = Math.abs(lumCurr - lumPrev);

          if (grad > maxGradient && grad > 30) {
            maxGradient = grad;
            bestBorderY = scanStartY + y;
          }
        }

        if (bestBorderY !== -1 && bestBorderY + cardH < H * 0.98) {
          cardY = bestBorderY + 2;
        }
      } catch (e) {}

      if (cardY < H * 0.48) {
        cardY = Math.round(H * 0.68);
      }

      const hasBack = hasCardContent(ctx, backX, cardY, cardW, cardH);
      if (W >= 800 && hasBack) {
        return {
          success: true,
          boxes: [
            {
              x: frontX,
              y: cardY,
              width: cardW,
              height: cardH,
              label: 'Front Side (Bottom Left)'
            },
            {
              x: backX,
              y: cardY,
              width: cardW,
              height: cardH,
              label: 'Back Side (Bottom Right)'
            }
          ],
          confidence: 0.94,
          method: 'pan-bottom-dual-heuristic',
          message: 'Both Front & Back PAN card boundaries extracted from LOWER portion.'
        };
      } else {
        const singleW = (W >= 800) ? cardW : Math.round(W * 0.9);
        const singleH = Math.round(singleW / CR80_ASPECT_RATIO);
        const singleX = (W >= 800) ? frontX : Math.round((W - singleW) / 2);
        const singleY = (W >= 800) ? cardY : Math.max(10, Math.round((H - singleH) / 2));
        return {
          success: true,
          boxes: [
            {
              x: singleX,
              y: singleY,
              width: singleW,
              height: singleH,
              label: 'PAN Card (Front Side)'
            }
          ],
          confidence: 0.90,
          method: 'pan-single-heuristic',
          message: 'Single PAN card extracted from LOWER portion.'
        };
      }
    }

    if (docType === 'voter') {
      // e-EPIC Voter Card: UPPER portion
      const cardW = Math.round(W * 0.44);
      const cardH = Math.round(cardW / CR80_ASPECT_RATIO);
      let cardY = Math.round(H * 0.08);
      const frontX = Math.round(W * 0.05);
      const backX = Math.round(W * 0.51);

      const scanStartY = Math.round(H * 0.03);
      const scanEndY = Math.round(H * 0.22);
      const sampleX = Math.round(frontX + cardW * 0.5);

      try {
        const colData = ctx.getImageData(sampleX - 5, scanStartY, 10, scanEndY - scanStartY).data;
        let bestBorderY = -1;
        let maxGradient = 0;

        for (let y = 1; y < (scanEndY - scanStartY) - 1; y++) {
          const idxPrev = ((y - 1) * 10 + 5) * 4;
          const idxCurr = (y * 10 + 5) * 4;
          const lumPrev = colData[idxPrev] * 0.299 + colData[idxPrev + 1] * 0.587 + colData[idxPrev + 2] * 0.114;
          const lumCurr = colData[idxCurr] * 0.299 + colData[idxCurr + 1] * 0.587 + colData[idxCurr + 2] * 0.114;
          const grad = Math.abs(lumCurr - lumPrev);

          if (grad > maxGradient && grad > 30) {
            maxGradient = grad;
            bestBorderY = scanStartY + y;
          }
        }

        if (bestBorderY !== -1 && bestBorderY + cardH < H * 0.52) {
          cardY = bestBorderY + 2;
        }
      } catch (e) {}

      if (cardY + cardH > H * 0.55) {
        cardY = Math.round(H * 0.07);
      }

      const hasBack = hasCardContent(ctx, backX, cardY, cardW, cardH);
      if (hasBack) {
        return {
          success: true,
          boxes: [
            {
              x: frontX,
              y: cardY,
              width: cardW,
              height: cardH,
              label: 'Front Side (Top Left)'
            },
            {
              x: backX,
              y: cardY,
              width: cardW,
              height: cardH,
              label: 'Back Side (Top Right)'
            }
          ],
          confidence: 0.90,
          method: 'voter-top-dual-heuristic',
          message: 'e-EPIC Voter Card Front & Back extracted from UPPER portion.'
        };
      } else {
        return {
          success: true,
          boxes: [
            {
              x: frontX,
              y: cardY,
              width: cardW,
              height: cardH,
              label: 'Front Side (Top Left)'
            }
          ],
          confidence: 0.90,
          method: 'voter-top-single-heuristic',
          message: 'e-EPIC Voter Card Front extracted from UPPER portion.'
        };
      }
    }

    if (docType === 'aadhaar') {
      // Aadhaar: LOWER portion
      const cardW = Math.round(W * 0.44);
      const cardH = Math.round(cardW / CR80_ASPECT_RATIO);
      let cardY = Math.round(H * 0.69);
      const frontX = Math.round(W * 0.05);
      const backX = Math.round(W * 0.51);

      const scanStartY = Math.round(H * 0.60);
      const scanEndY = Math.round(H * 0.78);
      const sampleX = Math.round(frontX + cardW * 0.5);

      try {
        const colData = ctx.getImageData(sampleX - 5, scanStartY, 10, scanEndY - scanStartY).data;
        let bestBorderY = -1;
        let maxGradient = 0;

        for (let y = 1; y < (scanEndY - scanStartY) - 1; y++) {
          const idxPrev = ((y - 1) * 10 + 5) * 4;
          const idxCurr = (y * 10 + 5) * 4;
          const lumPrev = colData[idxPrev] * 0.299 + colData[idxPrev + 1] * 0.587 + colData[idxPrev + 2] * 0.114;
          const lumCurr = colData[idxCurr] * 0.299 + colData[idxCurr + 1] * 0.587 + colData[idxCurr + 2] * 0.114;
          const grad = Math.abs(lumCurr - lumPrev);

          if (grad > maxGradient && grad > 30) {
            maxGradient = grad;
            bestBorderY = scanStartY + y;
          }
        }

        if (bestBorderY !== -1 && bestBorderY + cardH < H * 0.98) {
          cardY = bestBorderY + 2;
        }
      } catch (e) {}

      if (cardY + cardH > H) {
        cardY = H - cardH - Math.round(H * 0.03);
      }

      const hasBack = hasCardContent(ctx, backX, cardY, cardW, cardH);
      if (hasBack) {
        return {
          success: true,
          boxes: [
            {
              x: frontX,
              y: cardY,
              width: cardW,
              height: cardH,
              label: 'Front Side (Bottom Left)'
            },
            {
              x: backX,
              y: cardY,
              width: cardW,
              height: cardH,
              label: 'Back Side (Bottom Right)'
            }
          ],
          confidence: 0.91,
          method: 'aadhaar-bottom-dual-heuristic',
          message: 'Both Front & Back Aadhaar card boundaries extracted from LOWER portion.'
        };
      } else {
        return {
          success: true,
          boxes: [
            {
              x: frontX,
              y: cardY,
              width: cardW,
              height: cardH,
              label: 'Aadhaar Card (Front Side)'
            }
          ],
          confidence: 0.90,
          method: 'aadhaar-bottom-single-heuristic',
          message: 'Single Aadhaar card extracted from LOWER portion.'
        };
      }
    }

    // Generic fallback for custom / auto
    const genW = Math.round(W * 0.85);
    const genH = Math.round(genW / CR80_ASPECT_RATIO);
    return {
      success: true,
      boxes: [
        {
          x: Math.round((W - genW) / 2),
          y: Math.max(10, Math.round((H - genH) / 2)),
          width: genW,
          height: genH,
          label: 'Card Boundary'
        }
      ],
      confidence: 0.82,
      method: 'center-crop-fallback',
      message: 'Initial CR80 card bounding box placed in center.'
    };
  }

  return {
    detectCard,
    CR80_ASPECT_RATIO
  };
})();
