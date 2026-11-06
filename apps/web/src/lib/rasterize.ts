/**
 * Turns a laid-out element (the receipt) into a picture, so a thermal printer can print it as
 * dots. Printing a picture instead of text is what makes Arabic come out right: printers' own
 * Arabic fonts don't join letters or run right to left.
 *
 * How: copy the element with every computed style written inline, put it in an SVG
 * <foreignObject>, and draw that SVG on a canvas. Pictures inside are inlined first.
 */

const SKIP = new Set(["transition", "animation", "cursor", "pointer-events", "will-change"]);

function inlineStyles(from: Element, to: Element) {
  if (from instanceof HTMLElement && to instanceof HTMLElement) {
    const cs = getComputedStyle(from);
    let css = "";
    for (let i = 0; i < cs.length; i++) {
      const p = cs.item(i);
      if (SKIP.has(p) || p.startsWith("transition") || p.startsWith("animation")) continue;
      css += `${p}:${cs.getPropertyValue(p)};`;
    }
    to.setAttribute("style", css);
    to.removeAttribute("class");
  }
  for (let i = 0; i < from.children.length; i++) inlineStyles(from.children[i]!, to.children[i]!);
}

async function toDataUrl(src: string): Promise<string> {
  const blob = await (await fetch(src)).blob();
  return new Promise((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = bad;
    r.readAsDataURL(blob);
  });
}

/** The element drawn `widthDots` wide, on white. */
export async function elementToCanvas(el: HTMLElement, widthDots: number): Promise<HTMLCanvasElement> {
  const w = Math.ceil(el.offsetWidth);
  const h = Math.ceil(el.scrollHeight);
  const clone = el.cloneNode(true) as HTMLElement;
  inlineStyles(el, clone);
  clone.style.position = "static";
  clone.style.left = "0";
  clone.style.top = "0";
  clone.style.margin = "0";
  for (const img of Array.from(clone.querySelectorAll("img"))) {
    try {
      img.src = await toDataUrl(img.src);
    } catch {
      img.remove();
    }
  }
  const xml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">${xml}</foreignObject></svg>`;
  const image = new Image();
  image.decoding = "sync";
  await new Promise<void>((ok, bad) => {
    image.onload = () => ok();
    image.onerror = () => bad(new Error("render_failed"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  const scale = widthDots / w;
  const canvas = document.createElement("canvas");
  canvas.width = widthDots;
  canvas.height = Math.ceil(h * scale);
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}
