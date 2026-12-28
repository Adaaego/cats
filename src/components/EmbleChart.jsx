/**
 * React lifecycle bridge for Apache ECharts. Register only the modules that
 * Emble uses. SVG stays crisp in reports and typical parish-sized datasets;
 * future large-data visualizations can register a Canvas renderer.
 */
import { useEffect, useRef } from "react";
import { init, use } from "echarts/core";
import { BarChart, LineChart, PieChart, ScatterChart } from "echarts/charts";
import { AriaComponent, GridComponent, TooltipComponent, DataZoomComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { readEmbleChartTheme, embleChartOptions } from "../Lib/embleChartTheme";

use([BarChart, LineChart, PieChart, ScatterChart, AriaComponent,
  GridComponent, TooltipComponent, DataZoomComponent, SVGRenderer]);

export default function EmbleChart({
  buildOption, description, className = "",
}) {
  const host = useRef(null);
  const instance = useRef(null);
  const refresh = useRef(null);
  const latest = useRef({ buildOption, description });
  latest.current = { buildOption, description };

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let disposed = false;
    let frame = 0;
    let width = -1;
    let height = -1;

    function paint(force = false) {
      if (disposed) return;
      const w = node.clientWidth;
      const h = node.clientHeight;
      // Hidden pages can start with zero width during dashboard transitions.
      // Wait until their container is measurable before initializing ECharts.
      if (!w || !h) return;
      if (!instance.current) {
        instance.current = init(node, null, { renderer: "svg", width: w, height: h });
      } else if (w !== width || h !== height) {
        instance.current.resize({ width: w, height: h, animation: { duration: 0 } });
      } else if (!force) return;

      const theme = readEmbleChartTheme(node);
      const state = latest.current;
      const option = state.buildOption(theme, w, h);
      const defaults = embleChartOptions(theme, media.matches, state.description);
      instance.current.setOption({
        ...defaults,
        ...option,
        // Merge common tooltip styling with each chart's own formatter.
        tooltip: {
          ...defaults.tooltip, ...option.tooltip,
          confine: false,
          // Position in chart coordinates while keeping the popup visible
          // in the browser viewport, even for partially scrolled cards.
          position: (point, params, dom, rect, size) => {
            const bounds = node.getBoundingClientRect();
            const [tw, th] = size.contentSize;
            const margin = 8;
            const minX = margin - bounds.left;
            const maxX = window.innerWidth - margin - bounds.left - tw;
            const minY = margin - bounds.top;
            const maxY = window.innerHeight - margin - bounds.top - th;
            const x = point[0] + 14 <= maxX
              ? point[0] + 14 : point[0] - tw - 14;
            const y = point[1] + 14 <= maxY
              ? point[1] + 14 : point[1] - th - 14;
            const clamp = (v, min, max) => Math.max(min, Math.min(v, Math.max(min, max)));
            return [clamp(x, minX, maxX), clamp(y, minY, maxY)];
          },
        },
      }, { notMerge: true, lazyUpdate: false });
      width = w;
      height = h;
    }

    function schedule(force = false) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => paint(force));
    }

    refresh.current = () => schedule(true);
    const observer = new ResizeObserver(() => schedule());
    observer.observe(node);
    const motionChange = () => schedule(true);
    media.addEventListener("change", motionChange);
    // Font metrics affect chart labels. Repaint if a self-hosted webfont
    // finishes loading after the chart's first render.
    document.fonts?.ready.then(() => { if (!disposed) schedule(true); });
    // Body-mounted tooltips must not linger when a user scrolls the page.
    const hideTooltip = () => instance.current?.dispatchAction({ type: "hideTip" });
    window.addEventListener("scroll", hideTooltip, true);
    paint(true);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", hideTooltip, true);
      media.removeEventListener("change", motionChange);
      instance.current?.dispose();
      instance.current = null;
      refresh.current = null;
    };
  }, []);

  useEffect(() => {
    refresh.current?.();
  }, [buildOption, description]);

  return <div ref={host} className={"emble-chart " + className}
    role="img" aria-label={description} />;
}
