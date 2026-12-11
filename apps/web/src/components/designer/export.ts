import { getNodesBounds, getViewportForBounds, type Node } from "@xyflow/react";

/**
 * Exports the whole diagram (not just the visible viewport) as PNG or SVG (VIS-04). Rendering happens in the
 * browser from the live canvas DOM; nothing is uploaded.
 */
export async function exportDiagram(
  format: "png" | "svg",
  nodes: Node[],
  root: HTMLElement,
  fileBase: string,
) {
  const viewport = root.querySelector<HTMLElement>(".react-flow__viewport");
  if (!viewport) throw new Error("The canvas is not ready yet.");
  const bounds = getNodesBounds(nodes);
  const pad = 48;
  const width = Math.min(8000, Math.ceil(bounds.width + pad * 2));
  const height = Math.min(8000, Math.ceil(bounds.height + pad * 2));
  const vp = getViewportForBounds(bounds, width, height, 0.1, 2, `${pad}px`);
  const options = {
    backgroundColor:
      getComputedStyle(document.documentElement).getPropertyValue("--atlas-bg").trim() || undefined,
    width,
    height,
    style: {
      width: `${width}px`,
      height: `${height}px`,
      transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`,
    },
    // Interactive handles are UI chrome, not part of the architecture drawing.
    filter: (el: HTMLElement) => !el.classList?.contains("react-flow__handle"),
  };
  // Loaded on demand: html-to-image is only needed when someone exports, so it stays out of the route bundle.
  const { toPng, toSvg } = await import("html-to-image");
  const dataUrl =
    format === "png" ? await toPng(viewport, { ...options, pixelRatio: 2 }) : await toSvg(viewport, options);
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `${fileBase}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return dataUrl;
}
