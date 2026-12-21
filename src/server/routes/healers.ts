/**
 * Healers (autoheal / codeheal / business-heal). DESHABILITADOS POR DEFECTO
 * (P0 #3 del informe): escriben archivos del repo y ejecutan tsc — sin este
 * gate + auth eran un RCE activable por cualquiera. Las lecturas (GET) quedan
 * visibles; las mutaciones exigen AGLAIA_ENABLE_HEALERS=1.
 */
import express from "express";
import {
  getHealStatus,
  scanAndDiagnose,
  executeHealAction,
  executeAllAutoApply,
  getAvailableActions,
} from "../../autoHeal";
import {
  getStatus as getCodeHealStatus,
  scanCodebase,
  createPatch,
  applyPatch,
  rollbackPatch,
  getPendingPatches,
  getAppliedPatches,
  getPatch,
  listBackups,
  isEnabled,
  setEnabled,
} from "../../codeHealer";
import {
  getStatus as getBizHealStatus,
  scanBusinessErrors,
  createBusinessProposal,
  applyBusinessProposal,
  rollbackBusinessProposal,
  getPendingProposals,
  getAppliedProposals,
  getProposal,
  listBackups as listBusinessBackups,
  isEnabled as isBizEnabled,
  setEnabled as setBizEnabled,
} from "../../businessLogicHealer";

export function registerHealersRoutes(app: express.Express, deps: { enabled: boolean }): void {
  const { enabled } = deps;
// --- HEALERS DESHABILITADOS POR DEFECTO (P0 #3 del informe) ---
// autoheal/codeheal/business-heal escriben archivos del repo y ejecutan tsc.
// Sin este gate + auth, eran un RCE activable por cualquiera.
const HEALERS_ENABLED = process.env.AGLAIA_ENABLE_HEALERS === "1";
function healersGate(req: express.Request, res: express.Response, next: express.NextFunction) {
  // Las lecturas (GET status/patches/backups) quedan visibles; las mutaciones no.
  if (HEALERS_ENABLED || req.method === "GET") return next();
  res.status(403).json({
    error: "Healers deshabilitados por defecto. Para activarlos, arrancá con AGLAIA_ENABLE_HEALERS=1 (y tené AGLAIA_API_KEY definida).",
  });
}
for (const prefix of ["/api/autoheal", "/api/codeheal", "/api/business-heal"]) {
  app.use(prefix, healersGate);
}
if (HEALERS_ENABLED) {
  console.log("🩹 Healers de código ACTIVOS vía AGLAIA_ENABLE_HEALERS=1 (pueden escribir archivos del repo).");
} else {
  console.log("🩹 Healers de código deshabilitados (AGLAIA_ENABLE_HEALERS no definida). Solo lectura.");
}


// --- AUTO-HEAL ENDPOINTS ---

app.get("/api/autoheal/status", (_req, res) => {
  res.json(getHealStatus());
});

app.get("/api/autoheal/actions", (_req, res) => {
  res.json({ actions: getAvailableActions() });
});

app.post("/api/autoheal/scan", async (_req, res) => {
  try {
    const diagnoses = await scanAndDiagnose();
    const status = getHealStatus();
    status.lastScan = new Date().toISOString();
    res.json({ diagnoses, status });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Auto-heal scan failed" });
  }
});

app.post("/api/autoheal/execute", async (req, res) => {
  const { actionId, chatId, executeAllAutoApply: executeAll } = req.body || {};
  if (executeAll) {
    // Primero escanear, luego aplicar solo las de bajo riesgo auto-aplicables
    const diagnoses = await scanAndDiagnose();
    const results = await executeAllAutoApply(diagnoses);
    res.json({ executed: results, status: getHealStatus() });
    return;
  }
  if (!actionId) {
    return res.status(400).json({ error: "actionId is required." });
  }
  try {
    const result = await executeHealAction(actionId, chatId);
    res.json({ ...result, status: getHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Auto-heal execution failed" });
  }
});

// --- CODE HEALER ENDPOINTS ---

app.get("/api/codeheal/status", (_req, res) => {
  res.json({
    enabled: isEnabled(),
    ...getCodeHealStatus(),
  });
});

app.post("/api/codeheal/enable", (_req, res) => {
  setEnabled(true);
  res.json({ ok: true, enabled: true });
});

app.post("/api/codeheal/disable", (_req, res) => {
  setEnabled(false);
  res.json({ ok: true, enabled: false });
});

app.post("/api/codeheal/scan", async (_req, res) => {
  if (!isEnabled()) {
    return res.status(403).json({ error: "Code healer is disabled. Enable it first." });
  }
  try {
    const issues = await scanCodebase();
    res.json({ issues, count: issues.length, status: getCodeHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Code scan failed" });
  }
});

app.post("/api/codeheal/propose", async (req, res) => {
  if (!isEnabled()) {
    return res.status(403).json({ error: "Code healer is disabled. Enable it first." });
  }
  const { issueId, chatId } = req.body || {};
  if (!issueId) {
    return res.status(400).json({ error: "issueId is required." });
  }
  try {
    const result = await createPatch(issueId, chatId);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    if (!result.patch) {
      return res.status(404).json({ error: "Patch could not be created." });
    }
    res.json({
      patch: result.patch,
      requiresConfirmation: result.requiresConfirmation,
      status: getCodeHealStatus(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Patch proposal failed" });
  }
});

app.post("/api/codeheal/apply", async (req, res) => {
  if (!isEnabled()) {
    return res.status(403).json({ error: "Code healer is disabled. Enable it first." });
  }
  const { patchId, chatId } = req.body || {};
  if (!patchId) {
    return res.status(400).json({ error: "patchId is required." });
  }
  try {
    const result = await applyPatch(patchId, chatId);
    res.json({ ...result, status: getCodeHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Patch application failed" });
  }
});

app.post("/api/codeheal/rollback", async (req, res) => {
  if (!isEnabled()) {
    return res.status(403).json({ error: "Code healer is disabled. Enable it first." });
  }
  const { patchId } = req.body || {};
  if (!patchId) {
    return res.status(400).json({ error: "patchId is required." });
  }
  try {
    const result = await rollbackPatch(patchId);
    res.json({ ...result, status: getCodeHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Rollback failed" });
  }
});

app.get("/api/codeheal/patches/pending", (_req, res) => {
  res.json({ patches: getPendingPatches() });
});

app.get("/api/codeheal/patches/applied", (_req, res) => {
  res.json({ patches: getAppliedPatches() });
});

app.get("/api/codeheal/patches/:patchId", (req, res) => {
  const { patchId } = req.params;
  const patch = getPatch(patchId);
  if (!patch) {
    return res.status(404).json({ error: `Patch '${patchId}' not found.` });
  }
  res.json({ patch });
});

app.get("/api/codeheal/backups", (_req, res) => {
  res.json({ backups: listBackups() });
});

// --- BUSINESS LOGIC HEALER ENDPOINTS ---

app.get("/api/business-heal/status", (_req, res) => {
  res.json({
    enabled: isBizEnabled(),
    ...getBizHealStatus(),
  });
});

app.post("/api/business-heal/enable", (_req, res) => {
  setBizEnabled(true);
  res.json({ ok: true, enabled: true });
});

app.post("/api/business-heal/disable", (_req, res) => {
  setBizEnabled(false);
  res.json({ ok: true, enabled: false });
});

app.post("/api/business-heal/scan", async (_req, res) => {
  if (!isBizEnabled()) {
    return res.status(403).json({ error: "Business healer is disabled. Enable it first." });
  }
  try {
    const patterns = await scanBusinessErrors();
    res.json({ patterns, count: patterns.length, status: getBizHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Business error scan failed" });
  }
});

app.post("/api/business-heal/propose", async (req, res) => {
  if (!isBizEnabled()) {
    return res.status(403).json({ error: "Business healer is disabled. Enable it first." });
  }
  const { patternId, chatId } = req.body || {};
  if (!patternId) {
    return res.status(400).json({ error: "patternId is required." });
  }
  try {
    const result = await createBusinessProposal(patternId, chatId);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    if (!result.proposal) {
      return res.status(404).json({ error: "Proposal could not be created." });
    }
    res.json({
      proposal: result.proposal,
      requiresConfirmation: result.requiresConfirmation,
      status: getBizHealStatus(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Business proposal failed" });
  }
});

app.post("/api/business-heal/apply", async (req, res) => {
  if (!isBizEnabled()) {
    return res.status(403).json({ error: "Business healer is disabled. Enable it first." });
  }
  const { proposalId, chatId } = req.body || {};
  if (!proposalId) {
    return res.status(400).json({ error: "proposalId is required." });
  }
  try {
    const result = await applyBusinessProposal(proposalId, chatId);
    res.json({ ...result, status: getBizHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Business proposal application failed" });
  }
});

app.post("/api/business-heal/rollback", async (req, res) => {
  if (!isBizEnabled()) {
    return res.status(403).json({ error: "Business healer is disabled. Enable it first." });
  }
  const { proposalId } = req.body || {};
  if (!proposalId) {
    return res.status(400).json({ error: "proposalId is required." });
  }
  try {
    const result = await rollbackBusinessProposal(proposalId);
    res.json({ ...result, status: getBizHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Business rollback failed" });
  }
});

app.get("/api/business-heal/proposals/pending", (_req, res) => {
  res.json({ proposals: getPendingProposals() });
});

app.get("/api/business-heal/proposals/applied", (_req, res) => {
  res.json({ proposals: getAppliedProposals() });
});

app.get("/api/business-heal/proposals/:proposalId", (req, res) => {
  const { proposalId } = req.params;
  const proposal = getProposal(proposalId);
  if (!proposal) {
    return res.status(404).json({ error: `Proposal '${proposalId}' not found.` });
  }
  res.json({ proposal });
});

app.get("/api/business-heal/backups", (_req, res) => {
  res.json({ backups: listBusinessBackups() });
});

}
