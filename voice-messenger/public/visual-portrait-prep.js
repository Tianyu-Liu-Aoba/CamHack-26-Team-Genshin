const maxSide = 640;

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function decodePortrait(blob) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = makeCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    canvas.getContext("2d", { willReadFrequently: true }).drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    throw Error("Could not read this image. Choose another portrait.");
  } finally {
    bitmap?.close();
  }
}

function clearFlatBackdrop(source) {
  const { width, height } = source;
  const pixels = source.getContext("2d").getImageData(0, 0, width, height);
  const { data } = pixels;
  const border = [];
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) border.push(y * width, y * width + width - 1);
  const colours = new Map();
  for (const pixel of border) {
    const p = pixel * 4;
    if (data[p + 3] < 244) continue;
    const key = ((data[p] >> 4) << 8) | ((data[p + 1] >> 4) << 4) | (data[p + 2] >> 4);
    const group = colours.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    group.count++;
    group.r += data[p];
    group.g += data[p + 1];
    group.b += data[p + 2];
    colours.set(key, group);
  }
  const flat = [...colours.values()].sort((a, b) => b.count - a.count)[0];
  if (!flat || flat.count < border.length * .55) return source;

  const [r, g, b] = [flat.r, flat.g, flat.b].map((channel) => channel / flat.count);
  const tolerance = 38 ** 2;
  const visited = new Uint8Array(width * height);
  const stack = [];
  function visit(pixel) {
    if (visited[pixel]) return;
    visited[pixel] = 1;
    const p = pixel * 4;
    const distance = (data[p] - r) ** 2 + (data[p + 1] - g) ** 2 + (data[p + 2] - b) ** 2;
    if (data[p + 3] <= 20 || distance > tolerance) return;
    stack.push(pixel);
    data[p + 3] = 0;
  }
  for (const pixel of border) visit(pixel);
  let cleared = 0;
  while (stack.length) {
    const pixel = stack.pop();
    cleared++;
    if (pixel % width > 0) visit(pixel - 1);
    if (pixel % width < width - 1) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel + width < visited.length) visit(pixel + width);
  }
  if (cleared < width * height * .035 || cleared > width * height * .985) return source;
  const clean = makeCanvas(width, height);
  clean.getContext("2d", { willReadFrequently: true }).putImageData(pixels, 0, 0);
  return clean;
}

function alphaBounds(source, lastRow = source.height) {
  const { width } = source;
  const { data } = source.getContext("2d").getImageData(0, 0, width, lastRow);
  let left = width, top = lastRow, right = -1, bottom = -1;
  const spans = [];
  for (let y = 0; y < lastRow; y++) {
    let rowLeft = width, rowRight = -1;
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= 48) continue;
      rowLeft = Math.min(rowLeft, x);
      rowRight = x;
    }
    spans.push(Math.max(0, rowRight - rowLeft + 1));
    if (rowRight === -1) continue;
    left = Math.min(left, rowLeft);
    right = Math.max(right, rowRight);
    top = Math.min(top, y);
    bottom = y;
  }
  if (right === -1) throw Error("This image has no visible artwork.");
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1, spans };
}

function guessNeckline({ y, height, spans }) {
  const at = (fraction) => y + Math.floor(height * fraction);
  const headWidth = Math.max(...spans.slice(at(.2), at(.47)), 1);
  for (let row = at(.49); row < at(.82); row++) {
    if (spans[row] > headWidth * 1.17) return Math.max(25, Math.round((row - y) / height * 100) - 3);
  }
  return 100;
}

function neckSpan({ data, width }, row, center) {
  const start = (row * width + center) * 4;
  if (data[start + 3] < 220) return null;
  const limit = Math.round(width * .14);
  const first = Math.max(0, center - limit);
  const last = Math.min(width - 1, center + limit);
  // A head can have hair touching the neck. Follow skin colour as well as alpha.
  const matches = (x) => {
    const offset = (row * width + x) * 4;
    const distance = (data[offset] - data[start]) ** 2
      + (data[offset + 1] - data[start + 1]) ** 2
      + (data[offset + 2] - data[start + 2]) ** 2;
    return data[offset + 3] >= 180 && distance <= 72 ** 2;
  };
  let left = center, right = center;
  while (left > first && matches(left - 1)) left--;
  while (right < last && matches(right + 1)) right++;
  if (left === first && right === last) return null;
  return { left, right };
}

export function measureStageNeck(image) {
  const top = 289;
  const band = makeCanvas(512, 42);
  const context = band.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, top, band.width, band.height, 0, 0, band.width, band.height);
  const pixels = context.getImageData(0, 0, band.width, band.height);
  const spans = [];
  for (let row = band.height - 1; row >= 0 && spans.length < 12; row--) {
    const span = neckSpan(pixels, row, 256);
    if (span && span.right - span.left >= 25) spans.push({ ...span, row });
  }
  if (!spans.length) return null;
  const sample = spans[Math.floor(spans.length / 2)];
  const widths = spans.map(({ left, right }) => right - left + 1).sort((a, b) => a - b);
  const skin = [.32, .5, .68].map((fraction) => {
    const x = Math.round(sample.left + (sample.right - sample.left) * fraction);
    const offset = (sample.row * band.width + x) * 4;
    return `rgb(${pixels.data[offset]} ${pixels.data[offset + 1]} ${pixels.data[offset + 2]})`;
  });
  return {
    center: (sample.left + sample.right) / 2,
    width: widths[Math.floor(widths.length / 2)],
    skin,
    bottom: top + spans[0].row,
  };
}

export function fitGarmentOpening(image, canvas, outline, scale, offset) {
  const size = 512;
  const points = outline.trim().split(",").map((point) =>
    point.trim().split(/\s+/).map((value) => parseFloat(value) * size / 100));
  if (points.length < 3 || points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return false;

  const garment = makeCanvas(size, size);
  const source = garment.getContext("2d");
  source.drawImage(image, 0, 0, size, size);
  source.globalCompositeOperation = "destination-out";
  source.beginPath();
  source.moveTo(...points[0]);
  for (const point of points.slice(1)) source.lineTo(...point);
  source.closePath();
  source.fill();

  const xs = points.map(([x]) => x);
  const left = Math.floor(Math.min(...xs)) - 2;
  const right = Math.ceil(Math.max(...xs)) + 2;
  const leftAnchor = left - 64;
  const rightAnchor = right + 64;
  const cuts = [0, leftAnchor, left, right, rightAnchor, size];
  const base = Math.ceil(Math.max(...points.map(([, y]) => y)));
  const end = Math.min(size, base + 56);
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, size, size);

  // Keep the shoulder edges fixed. Blend the collar adjustment out below the opening.
  for (let y = 0; y < end; y += 2) {
    const height = Math.min(2, end - y);
    const progress = Math.max(0, (y - base) / (end - base));
    const blend = 1 - progress * progress * (3 - 2 * progress);
    const move = (x) => x + ((x - size / 2) * (scale - 1) + offset) * blend;
    const edges = [0, leftAnchor, move(left), move(right), rightAnchor, size];
    for (let i = 0; i < cuts.length - 1; i++) {
      context.drawImage(garment, cuts[i], y, cuts[i + 1] - cuts[i], height,
        edges[i], y, edges[i + 1] - edges[i], height);
    }
  }
  if (end < size) context.drawImage(garment, 0, end, size, size - end, 0, end, size, size - end);
  return true;
}

function neckCenter(source, crop) {
  const band = Math.max(1, Math.round(crop.height * .08));
  const pixels = source.getContext("2d").getImageData(crop.x, crop.y + crop.height - band, crop.width, band);
  const midpoint = Math.floor(crop.width / 2);
  const centers = [];
  for (let row = 0; row < band; row++) {
    const span = neckSpan(pixels, row, midpoint);
    if (span) centers.push((span.left + span.right + 1) / 2);
  }
  centers.sort((a, b) => a - b);
  return centers[Math.floor(centers.length / 2)] ?? crop.width / 2;
}

function framePortrait(source, bounds, automatic, neckline, neckBase = 329) {
  const lastRow = Math.min(source.height, bounds.y + Math.max(1, Math.round(bounds.height * neckline / 100)));
  const crop = automatic && neckline < 100 ? alphaBounds(source, lastRow) : bounds;
  if (!automatic) {
    const output = makeCanvas(crop.width, crop.height);
    output.getContext("2d").drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    return output;
  }
  const output = makeCanvas(512, 512);
  const scale = Math.min(330 / crop.width, (neckBase - 9) / crop.height);
  const width = crop.width * scale;
  const height = crop.height * scale;
  output.getContext("2d").drawImage(source, crop.x, crop.y, crop.width, crop.height, 256 - neckCenter(source, crop) * scale, neckBase - height, width, height);
  return output;
}

function toPng(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(Error("Could not prepare this image for upload."));
  }, "image/png"));
}

export async function cleanStoredPortrait(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) return null;
  const source = await decodePortrait(await response.blob());
  const clean = clearFlatBackdrop(source);
  if (clean === source) return null;
  return URL.createObjectURL(await toPng(framePortrait(clean, alphaBounds(clean), false, 100)));
}

export async function frameStoredHead(url, silver) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) return null;
  const source = await decodePortrait(await response.blob());
  const tightSilverCrop = silver && source.width === 238 && source.height === 308;
  if (tightSilverCrop) {
    // Both original Silver expressions include a shirt below the bare neck.
    source.getContext("2d").clearRect(72, 279, 96, source.height - 279);
    const head = framePortrait(source, alphaBounds(source), true, 100, 321);
    return URL.createObjectURL(await toPng(head));
  }
  if (silver && source.width === 512 && source.height === 512) return null;
  const clean = clearFlatBackdrop(source);
  const bounds = alphaBounds(clean);
  return URL.createObjectURL(await toPng(framePortrait(clean, bounds, true, guessNeckline(bounds))));
}

function hasOpaqueBackdrop(canvas) {
  const corners = [[0, 0], [canvas.width - 1, 0], [0, canvas.height - 1], [canvas.width - 1, canvas.height - 1]];
  const context = canvas.getContext("2d");
  return corners.every(([x, y]) => context.getImageData(x, y, 1, 1).data[3] > 240);
}

function checkReference(file) {
  const supported = ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif"];
  if (file.size > 25 * 1024 * 1024 || !supported.includes(file.type)) {
    throw Error("Choose a PNG, JPEG, WebP, AVIF, or GIF image up to 25 MB.");
  }
}

export async function avatarReference(file) {
  checkReference(file);
  const source = await decodePortrait(file);
  alphaBounds(source);
  return toPng(source);
}

async function requestDrawing(url, png, expressionEdit, signal) {
  const headers = { "Content-Type": "image/png" };
  if (expressionEdit) headers["X-Parlour-Expression-Edit"] = "1";
  const response = await fetch(url, { method: "POST", headers, body: png, signal });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = Error(body.error ?? "Could not redraw the avatar.");
    error.status = response.status;
    throw error;
  }
  return decodePortrait(await response.blob());
}

export async function referenceHasBackdrop(reference) {
  return hasOpaqueBackdrop(await decodePortrait(reference));
}

export async function drawAvatarProfile(reference, drawUrl) {
  const drawing = await requestDrawing(drawUrl, reference, false);
  const clean = clearFlatBackdrop(drawing);
  if (hasOpaqueBackdrop(clean)) throw Error("Codex returned a portrait with a background.");
  return toPng(framePortrait(clean, alphaBounds(clean), false, 100));
}

export function showDrawingProgress(container) {
  const progress = document.createElement("progress");
  progress.setAttribute("aria-label", "Avatar redraw");
  const timing = document.createElement("span");
  timing.setAttribute("aria-hidden", "true");
  const start = performance.now();
  const updateTime = () => {
    const seconds = Math.floor((performance.now() - start) / 1000);
    timing.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} elapsed · up to 4 min`;
  };
  updateTime();
  container.append(progress, timing);
  const timer = setInterval(updateTime, 1000);
  return () => {
    clearInterval(timer);
    progress.remove();
    timing.remove();
  };
}

export function encodeAvatarImage(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",", 2)[1]);
    reader.onerror = () => reject(Error("Could not read the avatar image."));
    reader.readAsDataURL(blob);
  });
}

export async function preparePortrait(file, { automatic, scene, drawUrl, expressionEdit = false, profileSlot = false }) {
  checkReference(file);
  const original = await decodePortrait(file);
  if (!scene.open) return null;
  let source, cleaned, sourceBounds, cleanBounds, originalBackdrop, cleanedBackdrop;
  const editor = document.createElement("dialog");
  editor.className = "visual-portrait-prep";
  editor.setAttribute("aria-labelledby", "visual-prep-title");
  editor.innerHTML = `
    <h3 id="visual-prep-title">Prepare your avatar</h3>
    <div class="visual-prep-preview"><canvas width="512" height="512" aria-label="Portrait preview"></canvas></div>
    <label class="visual-prep-background"><input type="checkbox" checked> Remove flat background</label>
    <label class="visual-prep-neckline">Neckline <input type="range" min="8" max="100" aria-label="Neckline crop"></label>
    <p class="visual-prep-hint"></p>
    <div class="visual-prep-drawing" ${drawUrl ? "" : "hidden"}>
      <p class="visual-prep-hint">Redrawing sends this image to Codex using the host’s ChatGPT account.</p>
      <button type="button" class="visual-button" id="visual-draw-avatar">${expressionEdit ? "Draw matching smile" : "Redraw with Codex"}</button>
      <button type="button" class="visual-button" id="visual-restore-avatar" hidden>Restore original</button>
      <p class="visual-prep-hint" role="status"></p>
      <div class="visual-drawing-progress"></div>
    </div>
    <form method="dialog" class="visual-prep-actions">
      <button class="visual-button" value="cancel">Cancel</button>
      <button class="visual-button visual-primary" value="use">Use avatar</button>
    </form>`;
  const preview = editor.querySelector("canvas");
  const checkbox = editor.querySelector('input[type="checkbox"]');
  const neckline = editor.querySelector('input[type="range"]');
  const hint = editor.querySelector(".visual-prep-hint");
  neckline.closest("label").hidden = !automatic;
  const drawButton = editor.querySelector("#visual-draw-avatar");
  const restore = editor.querySelector("#visual-restore-avatar");
  const useAvatar = editor.querySelector('[value="use"]');
  const status = editor.querySelector("[role=status]");
  const progress = editor.querySelector(".visual-drawing-progress");
  const controller = new AbortController();

  let result;
  let redrawn = false;
  function redraw() {
    const artwork = checkbox.checked ? cleaned : source;
    const bounds = checkbox.checked ? cleanBounds : sourceBounds;
    if (automatic) {
      const opaque = checkbox.checked ? cleanedBackdrop : originalBackdrop;
      hint.textContent = opaque
        ? (drawUrl ? "For a busy background, try Redraw with Codex or use a full portrait slot."
          : "For a busy background, choose a transparent image or use a full portrait slot.")
        : "Place the crop just below the neck, before the shoulders.";
    }
    result = framePortrait(artwork, bounds, automatic, Number(neckline.value));
    const scale = Math.min(512 / result.width, 512 / result.height);
    const width = result.width * scale;
    const height = result.height * scale;
    const context = preview.getContext("2d");
    context.clearRect(0, 0, 512, 512);
    context.drawImage(result, (512 - width) / 2, (512 - height) / 2, width, height);
  }

  function showSource(canvas, generated = false) {
    const bounds = alphaBounds(canvas);
    const cleanedCanvas = clearFlatBackdrop(canvas);
    const cleanedBounds = cleanedCanvas === canvas ? bounds : alphaBounds(cleanedCanvas);
    source = canvas;
    cleaned = cleanedCanvas;
    sourceBounds = bounds;
    cleanBounds = cleanedBounds;
    originalBackdrop = hasOpaqueBackdrop(source);
    cleanedBackdrop = cleaned === source ? originalBackdrop : hasOpaqueBackdrop(cleaned);
    checkbox.checked = true;
    checkbox.closest("label").hidden = cleaned === source;
    neckline.value = generated ? 100 : guessNeckline(cleanBounds);
    restore.hidden = !generated;
    redrawn = generated;
    useAvatar.disabled = expressionEdit && !redrawn;
    redraw();
  }

  drawButton.addEventListener("click", async () => {
    drawButton.disabled = restore.disabled = useAvatar.disabled = true;
    status.textContent = "Drawing your avatar. Allow up to four minutes.";
    const finishProgress = showDrawingProgress(progress);
    try {
      const canvas = await requestDrawing(drawUrl, await toPng(original), expressionEdit, controller.signal);
      if (!editor.open) return;
      showSource(canvas, true);
      status.textContent = "Preview the drawing before using it.";
    } catch (error) {
      if (editor.open) status.textContent = error.message;
    } finally {
      finishProgress();
      drawButton.disabled = restore.disabled = false;
      useAvatar.disabled = expressionEdit && !redrawn;
    }
  });
  restore.addEventListener("click", () => {
    showSource(original);
    status.textContent = "";
  });
  checkbox.addEventListener("change", redraw);
  neckline.addEventListener("input", redraw);
  showSource(original);
  scene.append(editor);
  editor.showModal();
  const decision = await new Promise((resolve) => editor.addEventListener("close", () => resolve(editor.returnValue), { once: true }));
  controller.abort();
  editor.remove();
  if (decision !== "use" || !scene.open) return null;
  const png = await toPng(result);
  return profileSlot ? { png, framed: !automatic && hasOpaqueBackdrop(result) } : png;
}
