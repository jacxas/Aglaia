import { DIMENSIONS, CONNECTORS, RULES, type Dimension, type Connector, type Rule } from "./model";

export type Diagnosis = {
  totalDimensions: number;
  visibleDimensions: Dimension[];
  blindDimensions: Dimension[];
  hiddenDimensions: Dimension[];
  coverage: number;
  healthScore: number;
  uniqueConnectors: { connector: Connector; uniqueDims: Dimension[] }[];
  triggeredRules: (Rule & { resolved: boolean; blindDimension?: Dimension })[];
  recommendations: Recommendation[];
  activeConnectors: Connector[];
  suggestedConnectors: { connector: Connector; reveals: Dimension[]; isUnique: boolean }[];
};

export type Recommendation = {
  priority: "critical" | "warning";
  title: string;
  description: string;
  analogy: string;
  missingDimension: Dimension;
  suggestedConnectors: { id: string; name: string; icon: string }[];
};

export function diagnose(selectedIds: string[]): Diagnosis {
  const active = CONNECTORS.filter((c) => selectedIds.includes(c.id));
  const visibleDimIds = new Set<string>();
  active.forEach((c) => c.dimensions.forEach((d) => visibleDimIds.add(d)));

  const visibleDimensions = DIMENSIONS.filter((d) => visibleDimIds.has(d.id));
  const blindDimensions = DIMENSIONS.filter((d) => !visibleDimIds.has(d.id));
  const hiddenDimensions = blindDimensions.filter((d) => d.hiddenByDefault);
  const coverage = Math.round((visibleDimensions.length / DIMENSIONS.length) * 100);

  // Unique connectors
  const uniqueConnectors = active
    .map((c) => {
      const uniqueDims = c.uniqueDimensions
        .filter((ud) => {
          const others = active.filter((oc) => oc.id !== c.id);
          return !others.some((oc) => oc.dimensions.includes(ud));
        })
        .map((ud) => DIMENSIONS.find((d) => d.id === ud)!)
        .filter(Boolean);
      return { connector: c, uniqueDims };
    })
    .filter((uc) => uc.uniqueDims.length > 0);

  // Suggested
  const suggestedConnectors = blindDimensions
    .map((dim) => {
      const candidates = CONNECTORS.filter(
        (c) => c.dimensions.includes(dim.id) && !selectedIds.includes(c.id)
      );
      if (candidates.length === 0) return null;
      const best = candidates.find((c) => c.uniqueDimensions.includes(dim.id)) || candidates[0];
      return { connector: best, reveals: [dim], isUnique: best.uniqueDimensions.includes(dim.id) };
    })
    .filter(Boolean) as { connector: Connector; reveals: Dimension[]; isUnique: boolean }[];

  // Rules
  const triggeredRules = RULES.map((rule) => {
    const hasAll = rule.hasDimensions.every((d) => visibleDimIds.has(d));
    const missingResolved = rule.missingDimensions.every((d) => visibleDimIds.has(d));
    const blindDim = rule.missingDimensions
      .map((d) => DIMENSIONS.find((dim) => dim.id === d))
      .find((d) => d !== undefined && !visibleDimIds.has(d.id));
    return { ...rule, hasAll, resolved: missingResolved, blindDimension: blindDim };
  }).filter((r) => r.hasAll);

  // Recommendations
  const recommendations: Recommendation[] = [];
  triggeredRules
    .filter((r) => !r.resolved && r.blindDimension)
    .forEach((rule) => {
      const blindDim = rule.blindDimension!;
      const suggestedConnectors = CONNECTORS.filter(
        (c) => c.dimensions.includes(blindDim.id) && !selectedIds.includes(c.id)
      ).map((c) => ({ id: c.id, name: c.name, icon: c.icon }));

      if (suggestedConnectors.length > 0 && !recommendations.find((r) => r.missingDimension.id === blindDim.id)) {
        recommendations.push({
          priority: rule.severity,
          title: rule.message,
          description: rule.condition,
          analogy: rule.analogy,
          missingDimension: blindDim,
          suggestedConnectors,
        });
      }
    });

  // Also add hidden dimension recommendations for visible gaps
  hiddenDimensions.forEach((dim) => {
    if (visibleDimIds.has(dim.id)) return;
    if (recommendations.find((r) => r.missingDimension.id === dim.id)) return;
    const candidates = CONNECTORS.filter(
      (c) => c.dimensions.includes(dim.id) && !selectedIds.includes(c.id)
    );
    if (candidates.length === 0) return;
    recommendations.push({
      priority: "warning",
      title: `Dimensión oculta: ${dim.name}`,
      description: dim.blindWithout,
      analogy: `Conecta ${candidates[0].name} para ver esta dimensión`,
      missingDimension: dim,
      suggestedConnectors: candidates.map((c) => ({ id: c.id, name: c.name, icon: c.icon })),
    });
  });

  const healthScore = Math.round(
    coverage * 0.4 +
    (100 - triggeredRules.filter((r) => !r.resolved).length * 15) * 0.35 +
    (100 - hiddenDimensions.length * 10) * 0.25
  );

  return {
    totalDimensions: DIMENSIONS.length,
    visibleDimensions,
    blindDimensions,
    hiddenDimensions,
    coverage: Math.min(100, coverage),
    healthScore: Math.max(0, Math.min(100, healthScore)),
    uniqueConnectors,
    triggeredRules,
    recommendations,
    activeConnectors: active,
    suggestedConnectors,
  };
}
