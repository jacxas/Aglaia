// ═══════════════════════════════════════════════════════════════════════════════
// CLAWS OS / AGLAIA OS — Kernel v2
// Redaction Engine (Puente Sanitizado Bifrontal)
// Path Redactor → Name Redactor → Secret Detector → Code Summarizer → Prompt Builder
// ═══════════════════════════════════════════════════════════════════════════════

import { globalEventBus } from './event-bus';

export interface RedactionStepResult {
  stage: string;
  inputLength: number;
  outputLength: number;
  redactions: number;
  output: string;
}

export interface RedactionReport {
  original: string;
  sanitized: string;
  steps: RedactionStepResult[];
  secretsRemoved: string[];
  totalRedactions: number;
}

export class PathRedactor {
  redact(input: string): RedactionStepResult {
    let out = input;
    let count = 0;
    const patterns: [RegExp, string][] = [
      [/C:\\Users\\[A-Za-z0-9_.-]+/g, '<local_user_path>'],
      [/\/home\/[a-z0-9_-]+/g, '<local_user_path>'],
      [/C:\\[A-Za-z0-9_\\.-]{5,}/g, '<local_path>'],
      [/\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/g, '<local_path>'],
    ];
    patterns.forEach(([re, rep]) => { const m = out.match(re); if (m) count += m.length; out = out.replace(re, rep); });
    return { stage: 'PathRedactor', inputLength: input.length, outputLength: out.length, redactions: count, output: out };
  }
}

export class NameRedactor {
  redact(input: string): RedactionStepResult {
    let out = input;
    let count = 0;
    const orgMap: Record<string, string> = {
      'ACME': '<organization_name>',
      'Acme': '<organization_name>',
      'acme': '<organization_name>',
      'Carlos': '<user_name>',
      'CARLOS': '<user_name>',
    };
    Object.entries(orgMap).forEach(([k, v]) => {
      const re = new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
      const m = out.match(re);
      if (m) count += m.length;
      out = out.replace(re, v);
    });
    return { stage: 'NameRedactor', inputLength: input.length, outputLength: out.length, redactions: count, output: out };
  }
}

export class SecretDetector {
  redact(input: string): RedactionStepResult {
    let out = input;
    let count = 0;
    const secrets: [RegExp, string][] = [
      [/sk_live_[a-zA-Z0-9_]+/g, '<secret_removed:stripe_live>'],
      [/sk_test_[a-zA-Z0-9_]+/g, '<secret_removed:stripe_test>'],
      [/sk-ant-[A-Za-z0-9_-]{10,}/g, '<secret_removed:anthropic_key>'],
      [/sk-proj-[A-Za-z0-9_-]{10,}/g, '<secret_removed:openai_project_key>'],
      [/AIza[A-Za-z0-9_-]{30,}/g, '<secret_removed:google_api_key>'],
      [/github_pat_[A-Za-z0-9_]{20,}/g, '<secret_removed:github_finegrained_pat>'],
      [/glpat-[A-Za-z0-9_-]{15,}/g, '<secret_removed:gitlab_pat>'],
      [/ghp_[a-zA-Z0-9]{36}/g, '<secret_removed:github_pat>'],
      [/xox[pborsa]-[0-9A-Za-z-]+/g, '<secret_removed:slack_token>'],
      [/AKIA[0-9A-Z]{16}/g, '<secret_removed:aws_key_id>'],
      [/-----BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY-----[\s\S]*?-----END (.*?PRIVATE KEY)?-----/g, '<secret_removed:private_key>'],
      [/postgres:\/\/[^\s'"]+/g, '<secret_removed:database_url>'],
      [/mongodb(\+srv)?:\/\/[^\s'"]+/g, '<secret_removed:database_url>'],
      [/[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}/g, '<secret_removed:jwt>'],
      [/STRIPE_(SECRET_)?KEY\s*=\s*[^\s\n]+/gi, 'STRIPE_SECRET_KEY=<secret_removed>'],
      [/API_KEY\s*=\s*[^\s\n]+/gi, 'API_KEY=<secret_removed>'],
      [/TOKEN\s*=\s*[^\s\n]+/gi, 'TOKEN=<secret_removed>'],
    ];
    secrets.forEach(([re, rep]) => {
      const m = out.match(re);
      if (m) count += m.length;
      out = out.replace(re, rep);
    });
    return { stage: 'SecretDetector', inputLength: input.length, outputLength: out.length, redactions: count, output: out };
  }
}

export class CodeSummarizer {
  summarize(input: string): RedactionStepResult {
    let out = input;
    let count = 0;
    // Reemplazar bloques de código largos por tags semánticos
    const codeBlockRe = /```[\s\S]*?```/g;
    const m1 = out.match(codeBlockRe);
    if (m1) { count += m1.length; out = out.replace(codeBlockRe, '<local_typescript_file>'); }
    // Reemplazar imports largos
    const importRe = /^(import|from|require|use|#include).*$/gm;
    const m2 = out.match(importRe);
    if (m2 && m2.length > 3) { count += m2.length - 1; out = out.replace(importRe, (match, _p, offset) => offset < 120 ? match : ''); out += '\n<imports_summarized>'; }
    return { stage: 'CodeSummarizer', inputLength: input.length, outputLength: out.length, redactions: count, output: out };
  }
}

export class PromptBuilder {
  build(sanitized: string, frameworkHint = ''): RedactionStepResult {
    const cleaned = sanitized.trim().replace(/\s{3,}/g, '\n\n');
    const prompt = [
      frameworkHint ? `Framework detectado: ${frameworkHint}` : '',
      'Consulta técnica sanitizada para oráculo externo:',
      '',
      cleaned,
      '',
      'Solicito: diagnóstico de causa raíz y patrón de solución recomendado. No incluir código propietario.'
    ].filter(Boolean).join('\n');
    return { stage: 'PromptBuilder', inputLength: sanitized.length, outputLength: prompt.length, redactions: 0, output: prompt };
  }
}

export class RedactionEngine {
  private pathRedactor = new PathRedactor();
  private nameRedactor = new NameRedactor();
  private secretDetector = new SecretDetector();
  private codeSummarizer = new CodeSummarizer();
  private promptBuilder = new PromptBuilder();

  sanitize(input: string, frameworkHint?: string): RedactionReport {
    const steps: RedactionStepResult[] = [];
    let current = input;

    const s1 = this.pathRedactor.redact(current); steps.push(s1); current = s1.output;
    const s2 = this.nameRedactor.redact(current); steps.push(s2); current = s2.output;
    const s3 = this.secretDetector.redact(current); steps.push(s3); current = s3.output;
    const s4 = this.codeSummarizer.summarize(current); steps.push(s4); current = s4.output;
    const s5 = this.promptBuilder.build(current, frameworkHint); steps.push(s5); current = s5.output;

    const secretsRemoved: string[] = [];
    steps.forEach(st => {
      const matches = st.output.match(/<secret_removed[^>]*>/g);
      if (matches) secretsRemoved.push(...matches);
    });

    const report: RedactionReport = {
      original: input,
      sanitized: current,
      steps,
      secretsRemoved: Array.from(new Set(secretsRemoved)),
      totalRedactions: steps.reduce((a, s) => a + s.redactions, 0),
    };

    globalEventBus.emit('redaction.applied', {
      totalRedactions: report.totalRedactions,
      secretsRemoved: report.secretsRemoved.length,
      stages: report.steps.map(s => s.stage)
    }, 'RedactionEngine');

    return report;
  }
}

export const globalRedactionEngine = new RedactionEngine();
