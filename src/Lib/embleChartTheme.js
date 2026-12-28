/**
 * Shared Emble visualization tokens. Read the actual workspace's styles so
 * parish and future diocesan charts inherit the same visual language.
 * All values passed to ECharts are resolved colors, not CSS variables.
 */
export const chartColors = Object.freeze({
  income: "#217A80",
  expense: "#B94B4B",
  positive: "#287A53",
  negative: "#B94B4B",
  adult: "#217A80",
  male: "#326784",
  female: "#9C6DA4",
  unknown: "#8B9294",
  child: "#B78B44",
  giving: "#217A80",
  planned: "#AAB7B5",
  sunday: "#217A80",
  midweek: "#527C9B",
  special: "#B78B44",
});

export const sourceColors = Object.freeze([
  "#217A80", "#527C9B", "#B78B44", "#9574A3", "#7D9291",
]);

const resolve = (style, name, fallback) => style.getPropertyValue(name).trim() || fallback;

export function readEmbleChartTheme(element) {
  const style = getComputedStyle(element);
  const colors = {
    ink: resolve(style, "--an-ink", "#233333"),
    muted: resolve(style, "--an-muted", "#657371"),
    line: resolve(style, "--an-line", "#E1E4DF"),
    surface: resolve(style, "--an-surface", "#FFFEFA"),
    soft: resolve(style, "--an-soft", "#F2F5F4"),
  };
  return {
    colors,
    fontFamily: style.fontFamily || "system-ui, sans-serif",
  };
}

// One chart theme for titles, ticks, lines and tooltips. Per-chart options
// override only the details needed for their type of data.
export function embleChartOptions({ colors, fontFamily }, reducedMotion, description) {
  return {
    color: [...sourceColors],
    backgroundColor: "transparent",
    textStyle: { color: colors.ink, fontFamily, fontSize: 12 },
    animation: !reducedMotion,
    animationDuration: 500,
    animationDurationUpdate: 300,
    animationEasing: "cubicOut",
    animationEasingUpdate: "cubicOut",
    aria: { enabled: true, label: { description } },
    tooltip: {
      // The dashboard scroll container can clip an in-chart HTML tooltip.
      // Attach it outside the card; the React bridge keeps it on screen.
      appendTo: "body",
      confine: false,
      triggerOn: "mousemove|click",
      className: "emble-chart-popup",
      hideDelay: 80,
      renderMode: "html",
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
      padding: [11, 13],
      textStyle: { color: colors.ink, fontFamily, fontSize: 12 },
      extraCssText: "border-radius:10px;box-shadow:0 6px 24px rgba(18,60,66,.10);max-width:min(320px,calc(100vw - 24px));white-space:normal;",
      transitionDuration: reducedMotion ? 0 : 0.12,
    },
  };
}

export function valueAxis(theme, formatter, count = false, minimum = 0) {
  const { colors } = theme;
  return {
    type: "value",
    min: minimum,
    minInterval: count ? 1 : undefined,
    splitNumber: 4,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: colors.muted, fontSize: 11, margin: 10, formatter },
    splitLine: { lineStyle: { color: colors.line, type: "dashed" } },
  };
}

// Tooltip formatters return HTML. All labels (including editable income
// accounts) must be escaped to prevent markup injection.
export function escapeChartText(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}
