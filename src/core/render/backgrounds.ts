export type StudioGradient = {
  id: string;
  label: string;
  stops: [string, string];
  css: string;
};

export const STUDIO_GRADIENTS: StudioGradient[] = [
  {
    id: "cobalt",
    label: "Cobalt",
    stops: ["#1d4ed8", "#0ea5e9"],
    css: "linear-gradient(135deg, #1d4ed8 0%, #0ea5e9 100%)",
  },
  {
    id: "slate",
    label: "Graphite",
    stops: ["#1e2430", "#334155"],
    css: "linear-gradient(135deg, #1e2430 0%, #334155 100%)",
  },
  {
    id: "mint",
    label: "Glacier",
    stops: ["#0f766e", "#2563eb"],
    css: "linear-gradient(135deg, #0f766e 0%, #2563eb 100%)",
  },
  {
    id: "sunset",
    label: "Ember",
    stops: ["#ea580c", "#be123c"],
    css: "linear-gradient(135deg, #ea580c 0%, #be123c 100%)",
  },
  {
    id: "aurora",
    label: "Oceanic",
    stops: ["#2563eb", "#0891b2"],
    css: "linear-gradient(135deg, #2563eb 0%, #0891b2 100%)",
  },
  {
    id: "mono",
    label: "Obsidian",
    stops: ["#14171f", "#272d3b"],
    css: "linear-gradient(135deg, #14171f 0%, #272d3b 100%)",
  },
];

export const STUDIO_SOLIDS: { color: string; label: string }[] = [
  { color: "#0e1015", label: "Carbon" },
  { color: "#181c26", label: "Slate" },
  { color: "#0c192c", label: "Midnight" },
  { color: "#111c19", label: "Forest" },
  { color: "#f1f5f9", label: "Studio Light" },
];

export function resolveGradientStops(id: string): [string, string] {
  return STUDIO_GRADIENTS.find((g) => g.id === id)?.stops ?? STUDIO_GRADIENTS[0]!.stops;
}

export function resolveGradientCss(id: string): string {
  return STUDIO_GRADIENTS.find((g) => g.id === id)?.css ?? STUDIO_GRADIENTS[0]!.css;
}
