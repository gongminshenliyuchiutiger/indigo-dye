/**
 * 典藏拍照與錄影攝影棚模組
 * 支援自訂尺寸、取景範圍縮放位移、多字體題字（直書/橫書）、傳統朱印落款、以及 3D 舞台動態錄影
 */
export class MediaStudio {
  constructor(scene3D, getTextureCanvas) {
    this.scene3D = scene3D;
    this.getTextureCanvas = getTextureCanvas;
    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.isRecording = false;
  }

  getTargetDimensions(ratioVal, customW, customH) {
    if (ratioVal === "custom") {
      return {
        w: Math.min(4096, Math.max(300, parseInt(customW, 10) || 1200)),
        h: Math.min(4096, Math.max(300, parseInt(customH, 10) || 900)),
      };
    }
    const [w, h] = ratioVal.split("x").map((n) => parseInt(n, 10));
    return { w: w || 1080, h: h || 1080 };
  }

  /**
   * 合成攝影棚成片（可用於即時預覽與高解析 PNG 下載）
   */
  renderComposition(targetCanvas, options, targetW, targetH) {
    targetCanvas.width = targetW;
    targetCanvas.height = targetH;
    const ctx = targetCanvas.getContext("2d");

    // 1. 和紙暖白底色
    ctx.fillStyle = "#f4f0e6";
    ctx.fillRect(0, 0, targetW, targetH);

    // 2. 取得來源影像（3D 畫布或 2D 花紋）
    const sourceEl =
      options.source === "2d"
        ? this.getTextureCanvas()
        : this.scene3D.renderer.domElement;

    const srcW = sourceEl.width || 800;
    const srcH = sourceEl.height || 600;
    const zoom = (options.zoom || 100) / 100;
    const panX = ((options.panX || 0) / 100) * targetW;
    const panY = ((options.panY || 0) / 100) * targetH;

    // Cover 方式計算繪製大小再乘以 zoom
    const scale = Math.max(targetW / srcW, targetH / srcH) * zoom;
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const dx = (targetW - drawW) / 2 + panX;
    const dy = (targetH - drawH) / 2 + panY;

    ctx.drawImage(sourceEl, dx, dy, drawW, drawH);

    // 3. 加註典雅文字（橫書或直書）
    const text = (options.text || "").trim();
    const scaleRatio = Math.min(targetW, targetH) / 600;
    if (text) {
      const fontSize = Math.round((options.fontSize || 38) * scaleRatio);
      ctx.save();
      ctx.font = `${fontSize}px ${options.font || "'Noto Serif TC', serif"}`;
      ctx.fillStyle = options.textColor || "#162944";
      ctx.textBaseline = "top";

      const margin = Math.round(36 * scaleRatio);
      if (options.dir === "vertical") {
        // 直書排版於右上角
        let x = targetW - margin - fontSize;
        let y = margin;
        for (const ch of text) {
          if (ch === "\n") {
            x -= fontSize * 1.35;
            y = margin;
            continue;
          }
          ctx.fillText(ch, x, y);
          y += fontSize * 1.18;
          if (y > targetH - margin * 2) {
            x -= fontSize * 1.35;
            y = margin;
          }
        }
      } else {
        // 橫書排版於左下角
        ctx.textBaseline = "bottom";
        ctx.fillText(text, margin, targetH - margin);
      }
      ctx.restore();
    }

    // 4. 繪製傳統朱紅篆刻落款印章
    const sealText = (options.sealText || "").trim().slice(0, 4);
    if (sealText) {
      this._drawSealStamp(ctx, sealText, options.sealStyle || "zhuwen", targetW, targetH, scaleRatio);
    }
  }

  _drawSealStamp(ctx, text, style, targetW, targetH, scaleRatio) {
    const size = Math.round(64 * scaleRatio);
    const margin = Math.round(36 * scaleRatio);
    const sx = targetW - margin - size;
    const sy = targetH - margin - size;
    const red = "#b83227";

    ctx.save();
    ctx.translate(sx, sy);

    if (style === "baiwen") {
      // 白文印：紅底白字
      ctx.fillStyle = red;
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = "#faf8f2";
    } else {
      // 朱文印：紅框紅字
      ctx.strokeStyle = red;
      ctx.lineWidth = Math.max(2, 3 * scaleRatio);
      ctx.strokeRect(0, 0, size, size);
      ctx.fillStyle = red;
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (text.length <= 2) {
      const fSize = Math.round(size * 0.42);
      ctx.font = `bold ${fSize}px "Ma Shan Zheng", "Noto Serif TC", serif`;
      if (text.length === 1) {
        ctx.fillText(text, size / 2, size / 2);
      } else {
        ctx.fillText(text[0], size / 2, size * 0.3);
        ctx.fillText(text[1], size / 2, size * 0.72);
      }
    } else {
      // 3~4 字采 2x2 古印排列
      const fSize = Math.round(size * 0.36);
      ctx.font = `bold ${fSize}px "Ma Shan Zheng", "Noto Serif TC", serif`;
      const positions = [
        [size * 0.72, size * 0.3],
        [size * 0.72, size * 0.72],
        [size * 0.28, size * 0.3],
        [size * 0.28, size * 0.72],
      ];
      for (let i = 0; i < text.length; i++) {
        ctx.fillText(text[i], positions[i][0], positions[i][1]);
      }
    }

    ctx.restore();
  }

  /**
   * 切換 3D 畫布錄影狀態
   */
  toggleRecording(onStopCallback) {
    if (this.isRecording) {
      this.mediaRecorder?.stop();
      this.isRecording = false;
      return false;
    }

    const canvas = this.scene3D.renderer.domElement;
    if (!canvas.captureStream) {
      alert("您的瀏覽器不支援畫布錄影功能，請使用最新版 Chrome / Edge。");
      return false;
    }

    const stream = canvas.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";

    this.recordedChunks = [];
    this.mediaRecorder = new MediaRecorder(stream, { mimeType });
    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.recordedChunks.push(e.data);
    };
    this.mediaRecorder.onstop = () => {
      const blob = new Blob(this.recordedChunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `indigo-dye-recording-${Date.now()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      if (onStopCallback) onStopCallback();
    };

    this.mediaRecorder.start();
    this.isRecording = true;
    return true;
  }
}
