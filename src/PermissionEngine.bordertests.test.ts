import { describe, expect, it } from "vitest";
import { PermissionEngine, type InterceptCallTool } from "./PermissionEngine";
import type { SovereignEventBus } from "./orbiter_kernel";

const bus = {} as unknown as SovereignEventBus;
const engine = () => new PermissionEngine(bus);

const tool = (name: string, risk: InterceptCallTool["risk"], extra: Partial<InterceptCallTool> = {}): InterceptCallTool => ({
  id: `tool-${name}`,
  name,
  risk,
  ...extra,
});

/**
 * Border-case tests for the collapsed decision tree in `evaluateStepRisk`.
 *
 * These cover combinations that the original nested ternary either reached
 * through a confusing fallthrough (`medium + allow`) or through a dead branch
 * (`'confirm' === configuredRiskAction` was written in reverse and could
 * never be true at that point). After the refactor, every reachable
 * combination is exercised below.
 */
describe("PermissionEngine.evaluateStepRisk — decision-tree border cases", () => {
  it("exige confirmación cuando el riesgo es medio aunque riskActions.medium='allow'", () => {
    // This combination previously fell through the nested ternary in a confusing
    // way. After the refactor, medium risk always requires confirmation unless
    // the tool is trusted.
    const e = engine();
    e.updatePolicy({ riskActions: { medium: "allow" } });
    const result = e.evaluateStepRisk(tool("write_note", "medium"), { text: "hola" });
    expect(result.effectiveRisk).toBe("medium");
    expect(result.decision).toBe("require_confirmation");
    expect(result.blockedByPolicy).toBe(false);
  });

  it("permite riesgo bajo cuando riskActions.low='allow' (comportamiento por defecto)", () => {
    const e = engine();
    // Default policy already sets low='allow'; make it explicit for the test.
    e.updatePolicy({ riskActions: { low: "allow" } });
    const result = e.evaluateStepRisk(tool("read_note", "low"), { id: 1 });
    expect(result.effectiveRisk).toBe("low");
    expect(result.decision).toBe("allow");
    expect(result.blockedByPolicy).toBe(false);
  });

  it("bloquea riesgo bajo cuando riskActions.low='block'", () => {
    // Covers the P6 risk-action block path that the old ternary could not
    // reach because it lived below the block checks.
    const e = engine();
    e.updatePolicy({ riskActions: { low: "block" } });
    const result = e.evaluateStepRisk(tool("read_note", "low"), { id: 1 });
    expect(result.effectiveRisk).toBe("low");
    expect(result.blockedByPolicy).toBe(true);
    expect(result.decision).toBe("block");
    expect(result.policyRuleTriggered).toBe("risk_action_low_block");
  });

  it("exige confirmación cuando riskActions.low='confirm' (override explícito)", () => {
    // Covers the explicit 'confirm' branch that was dead in the old ternary.
    const e = engine();
    e.updatePolicy({ riskActions: { low: "confirm" } });
    const result = e.evaluateStepRisk(tool("read_note", "low"), { id: 1 });
    expect(result.effectiveRisk).toBe("low");
    expect(result.blockedByPolicy).toBe(false);
    expect(result.decision).toBe("require_confirmation");
    expect(result.requiresConfirmation).toBe(true);
  });

  it("trustedTools autoriza riesgo medio aunque riskActions.medium='confirm' (default)", () => {
    // Trust grant still wins over medium-risk confirmation requirement.
    const e = engine();
    e.updatePolicy({ trustedTools: ["write_note"] });
    const result = e.evaluateStepRisk(tool("write_note", "medium"), { text: "ok" });
    expect(result.decision).toBe("allow");
  });

  it("trustedTools NO autoriza riesgo alto (límite superior del trust grant)", () => {
    // Trust is capped at medium; high/critical still requires human confirmation.
    const e = engine();
    e.updatePolicy({ trustedTools: ["dangerous_op"] });
    const result = e.evaluateStepRisk(tool("dangerous_op", "high"), {});
    expect(result.decision).toBe("require_confirmation");
    expect(result.effectiveRisk).toBe("high");
  });
});
