import { useState } from "react";

type SectionHeadingProps = {
  eyebrow: string;
  title: string;
  description: string;
};

type CodeBlockProps = {
  label: string;
  code: string;
};

const providers = [
  {
    key: "openai",
    name: "OpenAI",
    model: "gpt-4.1-mini",
    accent: "from-emerald-400 to-cyan-400",
    description:
      "Use a unified chat model interface while taking advantage of OpenAI's latest reasoning and tool-calling models.",
  },
  {
    key: "anthropic",
    name: "Anthropic",
    model: "claude-sonnet-4-0",
    accent: "from-orange-400 to-rose-400",
    description:
      "Switch to Claude for long-context reasoning and structured agent plans without changing the rest of your chain.",
  },
  {
    key: "google",
    name: "Google",
    model: "gemini-2.5-pro",
    accent: "from-sky-400 to-indigo-400",
    description:
      "Target Gemini models through the same abstractions for prompts, parsers, retrievers, and tools.",
  },
  {
    key: "local",
    name: "Local / OSS",
    model: "llama-3.1-70b",
    accent: "from-fuchsia-400 to-violet-400",
    description:
      "Run on local or self-hosted endpoints when privacy, latency, or cost control matters most.",
  },
] as const;

type ProviderKey = (typeof providers)[number]["key"];

const providerSnippets: Record<ProviderKey, string> = {
  openai: `from chainforge import ChatModel, PromptTemplate, Chain

llm = ChatModel.from_provider(
    provider="openai",
    model="gpt-4.1-mini",
    temperature=0.2,
)

chain = Chain(
    PromptTemplate("Summarize {topic} for an executive audience."),
    llm,
)

print(chain.invoke({"topic": "retrieval-augmented generation"}))`,
  anthropic: `from chainforge import ChatModel, PromptTemplate, Chain

llm = ChatModel.from_provider(
    provider="anthropic",
    model="claude-sonnet-4-0",
    temperature=0.2,
)

chain = Chain(
    PromptTemplate("Summarize {topic} for an executive audience."),
    llm,
)

print(chain.invoke({"topic": "retrieval-augmented generation"}))`,
  google: `from chainforge import ChatModel, PromptTemplate, Chain

llm = ChatModel.from_provider(
    provider="google",
    model="gemini-2.5-pro",
    temperature=0.2,
)

chain = Chain(
    PromptTemplate("Summarize {topic} for an executive audience."),
    llm,
)

print(chain.invoke({"topic": "retrieval-augmented generation"}))`,
  local: `from chainforge import ChatModel, PromptTemplate, Chain

llm = ChatModel.from_provider(
    provider="local",
    model="llama-3.1-70b",
    base_url="http://localhost:11434/v1",
    temperature=0.2,
)

chain = Chain(
    PromptTemplate("Summarize {topic} for an executive audience."),
    llm,
)

print(chain.invoke({"topic": "retrieval-augmented generation"}))`,
};

const featureCards = [
  {
    title: "Standard model interfaces",
    text: "Build once against a clean Python API for chat models, embeddings, prompts, parsers, memory, and output schemas.",
  },
  {
    title: "RAG for private data",
    text: "Connect files, SQL, SaaS apps, vector stores, and internal systems so your applications can answer with grounded context.",
  },
  {
    title: "Agent engineering platform",
    text: "Turn tools into composable capabilities with planning, retries, structured actions, human review, and runtime visibility.",
  },
  {
    title: "Extensible ecosystem",
    text: "Publish integrations as modular packages so the community can add new providers, retrievers, tools, and observability hooks.",
  },
];

const architectureLayers = [
  {
    title: "Core primitives",
    items: ["Prompt templates", "Chat models", "Embeddings", "Output parsers"],
  },
  {
    title: "Composition",
    items: ["Chains", "Retrievers", "Routers", "Memory"],
  },
  {
    title: "Agent runtime",
    items: ["Tools", "Planning", "Action loops", "Human approval"],
  },
  {
    title: "Operations",
    items: ["Tracing", "Eval sets", "Guardrails", "Deployment hooks"],
  },
];

const ragSteps = [
  {
    step: "01",
    title: "Ingest",
    text: "Load documents, tickets, PDFs, code, wiki pages, and database rows through source-specific loaders.",
  },
  {
    step: "02",
    title: "Index",
    text: "Chunk, enrich, embed, and sync data into the vector database or hybrid search backend of your choice.",
  },
  {
    step: "03",
    title: "Retrieve",
    text: "Use semantic search, metadata filters, re-ranking, and query rewriting to pull the right context for each request.",
  },
  {
    step: "04",
    title: "Generate",
    text: "Compose retrieved context with prompt templates, system policies, and structured outputs for reliable answers.",
  },
  {
    step: "05",
    title: "Evaluate",
    text: "Measure grounding, latency, hallucination rate, and task success so your RAG app improves over time.",
  },
];

const agentCapabilities = [
  "Tool calling with typed input/output schemas",
  "Multi-step planning and dynamic tool selection",
  "Long-running tasks with checkpoints and resumes",
  "Human-in-the-loop review gates",
  "Session memory and shared state",
  "Tracing, evaluation, and policy enforcement",
];

const workflowSteps = [
  {
    title: "Stateful graphs",
    text: "Define a shared state object and let every node read, write, and validate the same execution context.",
  },
  {
    title: "Loops + branches",
    text: "Model retry loops, reflection passes, escalation paths, and conditional routing without hacking them into prompts.",
  },
  {
    title: "Controllability",
    text: "Pause, inspect, replay, or override any step when building production-grade agents that need deterministic behavior.",
  },
];

const integrationColumns = [
  {
    title: "Model providers",
    items: ["OpenAI", "Anthropic", "Google", "Azure", "Mistral", "Groq"],
  },
  {
    title: "Data + retrieval",
    items: ["Postgres", "Pinecone", "Weaviate", "Milvus", "S3", "Confluence"],
  },
  {
    title: "Tools + observability",
    items: ["Slack", "GitHub", "Notion", "Zapier", "Langfuse", "OpenTelemetry"],
  },
];

function SectionHeading({ eyebrow, title, description }: SectionHeadingProps) {
  return (
    <div className="max-w-2xl space-y-4">
      <div className="inline-flex rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-cyan-200">
        {eyebrow}
      </div>
      <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">{title}</h2>
      <p className="text-base leading-7 text-slate-300 sm:text-lg">{description}</p>
    </div>
  );
}

function CodeBlock({ label, code }: CodeBlockProps) {
  return (
    <div className="overflow-hidden rounded-3xl border border-white/10 bg-slate-950/90 shadow-2xl shadow-cyan-950/30">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-5 py-3 text-sm text-slate-300">
        <span>{label}</span>
        <div className="flex gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </div>
      </div>
      <pre className="overflow-x-auto p-5 text-sm leading-7 text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function App() {
  const [activeProvider, setActiveProvider] = useState<ProviderKey>("openai");
  const currentProvider = providers.find((provider) => provider.key === activeProvider) ?? providers[0];

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute left-0 top-0 h-96 w-96 rounded-full bg-cyan-500/18 blur-3xl" />
        <div className="absolute right-0 top-1/3 h-[28rem] w-[28rem] rounded-full bg-fuchsia-500/14 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-[24rem] w-[24rem] rounded-full bg-indigo-500/16 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.08),_transparent_32%),linear-gradient(to_bottom,_rgba(15,23,42,0.4),_rgba(2,6,23,0.95))]" />
      </div>

      <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-8">
          <a href="#top" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-500 text-lg font-black text-slate-950 shadow-lg shadow-cyan-900/40">
              C
            </div>
            <div>
              <div className="font-semibold tracking-tight text-white">ChainForge</div>
              <div className="text-xs text-slate-400">Python framework + agent engineering platform</div>
            </div>
          </a>

          <nav className="hidden items-center gap-6 text-sm text-slate-300 md:flex">
            <a className="transition hover:text-white" href="#architecture">
              Architecture
            </a>
            <a className="transition hover:text-white" href="#rag">
              RAG
            </a>
            <a className="transition hover:text-white" href="#agents">
              Agents
            </a>
            <a className="transition hover:text-white" href="#workflow">
              FlowGraph
            </a>
            <a className="transition hover:text-white" href="#ecosystem">
              Ecosystem
            </a>
          </nav>

          <a
            href="#get-started"
            className="rounded-full border border-cyan-400/40 bg-cyan-400/10 px-4 py-2 text-sm font-medium text-cyan-100 transition hover:border-cyan-300 hover:bg-cyan-400/20"
          >
            Start building
          </a>
        </div>
      </header>

      <main id="top">
        <section className="mx-auto grid max-w-7xl gap-14 px-6 pb-24 pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:pb-28 lg:pt-24">
          <div className="space-y-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-200 shadow-lg shadow-slate-950/40">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              Build LLM apps, RAG systems, and agents on one standard interface
            </div>

            <div className="space-y-6">
              <h1 className="max-w-4xl text-5xl font-semibold tracking-tight text-white sm:text-6xl lg:text-7xl">
                A composable Python framework for serious LLM application development.
              </h1>
              <p className="max-w-2xl text-lg leading-8 text-slate-300 sm:text-xl">
                Chain together prompts, models, retrievers, tools, and agent logic with modular building blocks.
                Swap providers like OpenAI, Anthropic, or Google without rewriting your app, ground responses in
                private data, and graduate to controllable workflow graphs when your agents need loops and state.
              </p>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row">
              <a
                href="#get-started"
                className="inline-flex items-center justify-center rounded-full bg-white px-6 py-3 text-sm font-semibold text-slate-950 transition hover:bg-slate-100"
              >
                Explore the framework
              </a>
              <a
                href="#workflow"
                className="inline-flex items-center justify-center rounded-full border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                See controllable workflows
              </a>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {[
                ["40+", "plug-in points for providers, retrievers, and tools"],
                ["RAG-first", "private knowledge pipelines with evaluation hooks"],
                ["Agent-ready", "tool use, loops, memory, and human review"],
              ].map(([value, label]) => (
                <div key={value} className="rounded-3xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                  <div className="text-2xl font-semibold text-white">{value}</div>
                  <div className="mt-2 text-sm leading-6 text-slate-300">{label}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3 pt-2 text-sm text-slate-300">
              {[
                "OpenAI",
                "Anthropic",
                "Google",
                "Azure",
                "Pinecone",
                "Weaviate",
                "Postgres",
                "Slack",
              ].map((item) => (
                <span key={item} className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                  {item}
                </span>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-cyan-400/20 via-transparent to-fuchsia-400/20 blur-2xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-slate-900/80 p-6 shadow-2xl shadow-cyan-950/25 backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-cyan-200">Runtime architecture</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight text-white">One framework, many layers</div>
                </div>
                <div className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-200">
                  Production ready
                </div>
              </div>

              <div className="mt-8 space-y-4">
                <div className="rounded-3xl border border-cyan-400/20 bg-cyan-400/10 p-5">
                  <div className="text-xs uppercase tracking-[0.22em] text-cyan-100">Application layer</div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {[
                      "Chat apps",
                      "RAG copilots",
                      "Autonomous agents",
                    ].map((item) => (
                      <div key={item} className="rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-sm text-slate-100">
                        {item}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-3xl border border-white/10 bg-white/5 p-5">
                    <div className="text-sm font-semibold text-white">Composable runtime</div>
                    <div className="mt-4 flex flex-wrap gap-2 text-sm text-slate-200">
                      {[
                        "Prompts",
                        "Models",
                        "Chains",
                        "Retrievers",
                        "Memory",
                        "Parsers",
                        "Tools",
                        "Agents",
                      ].map((item) => (
                        <span key={item} className="rounded-full border border-white/10 bg-slate-950/50 px-3 py-1.5">
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-white/10 bg-white/5 p-5">
                    <div className="text-sm font-semibold text-white">Advanced control plane</div>
                    <div className="mt-4 space-y-3 text-sm text-slate-300">
                      <div className="rounded-2xl border border-white/10 bg-slate-950/50 px-4 py-3">FlowGraph for loops, branching, and shared state</div>
                      <div className="rounded-2xl border border-white/10 bg-slate-950/50 px-4 py-3">Tracing, evaluation, and guardrails for production visibility</div>
                    </div>
                  </div>
                </div>

                <CodeBlock
                  label="provider_swap.py"
                  code={`from chainforge import ChatModel\n\nllm = ChatModel.from_provider(\n    provider=\"${currentProvider.name.toLowerCase().includes("local") ? "local" : currentProvider.name.toLowerCase()}\",\n    model=\"${currentProvider.model}\",\n)\n\n# Everything else in your app stays the same.`}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            {featureCards.map((feature) => (
              <div key={feature.title} className="rounded-[1.75rem] border border-white/10 bg-white/5 p-6 backdrop-blur-sm">
                <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400/30 to-indigo-400/30 text-lg font-semibold text-white">
                  ✦
                </div>
                <h3 className="text-xl font-semibold text-white">{feature.title}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-300">{feature.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="architecture" className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="grid gap-14 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <SectionHeading
              eyebrow="Architecture"
              title="A layered system developers can learn once and extend everywhere."
              description="The core framework gives you a standard vocabulary for composing LLM applications. Model calls, retrieval, tool use, memory, and evaluation all plug into predictable interfaces so teams can swap implementations without touching business logic."
            />

            <div className="grid gap-4">
              {architectureLayers.map((layer, index) => (
                <div
                  key={layer.title}
                  className="relative overflow-hidden rounded-[1.75rem] border border-white/10 bg-white/5 p-6 backdrop-blur-sm"
                >
                  <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-cyan-400 via-sky-400 to-fuchsia-400 opacity-80" />
                  <div className="pl-4">
                    <div className="text-xs uppercase tracking-[0.24em] text-slate-400">Layer {index + 1}</div>
                    <h3 className="mt-2 text-xl font-semibold text-white">{layer.title}</h3>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {layer.items.map((item) => (
                        <span key={item} className="rounded-full border border-white/10 bg-slate-950/45 px-3 py-1.5 text-sm text-slate-200">
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <SectionHeading
              eyebrow="Provider portability"
              title="Connect to top LLM providers and swap them a-la-carte."
              description="Use the same chain definitions, retrieval stack, and agent runtime while changing only the provider adapter. This makes experimentation faster and gives infrastructure teams leverage when models, costs, or requirements change."
            />

            <div className="space-y-5">
              <div className="flex flex-wrap gap-3">
                {providers.map((provider) => {
                  const active = provider.key === activeProvider;
                  return (
                    <button
                      key={provider.key}
                      onClick={() => setActiveProvider(provider.key)}
                      className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                        active
                          ? "border-white bg-white text-slate-950"
                          : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                      }`}
                    >
                      {provider.name}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-[1.75rem] border border-white/10 bg-white/5 p-6 backdrop-blur-sm">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-xs uppercase tracking-[0.24em] text-slate-400">Active adapter</div>
                    <div className="mt-2 text-2xl font-semibold text-white">{currentProvider.name}</div>
                    <p className="mt-2 max-w-xl text-sm leading-7 text-slate-300">{currentProvider.description}</p>
                  </div>
                  <div className={`rounded-2xl bg-gradient-to-br ${currentProvider.accent} p-[1px]`}>
                    <div className="rounded-2xl bg-slate-950/95 px-4 py-3 text-right">
                      <div className="text-xs uppercase tracking-[0.22em] text-slate-400">Default model</div>
                      <div className="mt-2 text-lg font-semibold text-white">{currentProvider.model}</div>
                    </div>
                  </div>
                </div>
              </div>

              <CodeBlock label={`${currentProvider.name.toLowerCase().replace(/\s+/g, "_")}.py`} code={providerSnippets[activeProvider]} />
            </div>
          </div>
        </section>

        <section id="rag" className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <SectionHeading
            eyebrow="RAG + private data"
            title="Ground model responses in the systems your business actually runs on."
            description="ChainForge makes retrieval-augmented generation a first-class capability. Bring in private knowledge from internal documents, databases, software tools, and event streams, then assemble retrieval pipelines that stay modular and testable."
          />

          <div className="mt-12 grid gap-5 lg:grid-cols-5">
            {ragSteps.map((step) => (
              <div key={step.step} className="rounded-[1.75rem] border border-white/10 bg-white/5 p-6 backdrop-blur-sm">
                <div className="text-sm font-semibold text-cyan-200">{step.step}</div>
                <h3 className="mt-3 text-xl font-semibold text-white">{step.title}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-300">{step.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
            <CodeBlock
              label="rag_pipeline.py"
              code={`from chainforge import ChatModel, RetrievalChain
from chainforge.retrievers import HybridRetriever
from chainforge.sources import ConfluenceLoader, PostgresLoader

knowledge = HybridRetriever.from_sources([
    ConfluenceLoader(space="eng"),
    PostgresLoader(table="support_tickets"),
])

assistant = RetrievalChain(
    retriever=knowledge,
    llm=ChatModel.from_provider(provider="openai", model="gpt-4.1-mini"),
    system_prompt="Answer with citations and say when evidence is missing.",
)

result = assistant.invoke({"question": "Why are enterprise renewals slipping?"})
print(result.answer)
print(result.citations)`}
            />

            <div className="space-y-5">
              {[
                {
                  title: "Source connectors",
                  text: "Pull from files, object storage, SaaS apps, SQL, vector stores, and bespoke loaders built by your team.",
                },
                {
                  title: "Retrieval strategies",
                  text: "Combine embeddings, keyword search, metadata filters, re-ranking, and query transformation in one retriever graph.",
                },
                {
                  title: "Quality controls",
                  text: "Add citations, structured outputs, offline evals, and guardrails to reduce hallucinations in production.",
                },
              ].map((item) => (
                <div key={item.title} className="rounded-[1.75rem] border border-white/10 bg-white/5 p-6 backdrop-blur-sm">
                  <h3 className="text-xl font-semibold text-white">{item.title}</h3>
                  <p className="mt-3 text-sm leading-7 text-slate-300">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="agents" className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
            <SectionHeading
              eyebrow="Agent engineering"
              title="Build agents that do more than call a model once."
              description="Expose tools, APIs, and business actions through typed interfaces so your agent runtime can plan, execute, observe, and recover. Use simple agent abstractions for common cases and move to controllable workflows when complexity grows."
            />

            <div className="grid gap-5 md:grid-cols-2">
              {agentCapabilities.map((capability) => (
                <div key={capability} className="rounded-[1.75rem] border border-white/10 bg-white/5 p-6 backdrop-blur-sm">
                  <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-400/30 to-cyan-400/30 text-lg">
                    ⚙
                  </div>
                  <p className="text-sm leading-7 text-slate-200">{capability}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="workflow" className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
            <div className="space-y-8">
              <SectionHeading
                eyebrow="FlowGraph"
                title="A separate advanced library for controllable agent workflows."
                description="When your agent needs explicit state, loops, branching, checkpoints, retries, or human intervention, FlowGraph gives you a graph-based runtime tailored for long-lived workflows. It feels like the power-user companion to ChainForge's higher-level APIs."
              />

              <div className="grid gap-4 sm:grid-cols-3">
                {workflowSteps.map((step) => (
                  <div key={step.title} className="rounded-[1.75rem] border border-white/10 bg-white/5 p-5 backdrop-blur-sm">
                    <h3 className="text-lg font-semibold text-white">{step.title}</h3>
                    <p className="mt-3 text-sm leading-7 text-slate-300">{step.text}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-[2rem] border border-cyan-400/20 bg-gradient-to-br from-cyan-400/10 via-white/5 to-fuchsia-400/10 p-6">
                <div className="grid gap-4 md:grid-cols-4">
                  {[
                    "plan",
                    "search",
                    "reflect",
                    "answer",
                  ].map((node, index) => (
                    <div key={node} className="relative rounded-3xl border border-white/10 bg-slate-950/55 p-4 text-center">
                      <div className="text-xs uppercase tracking-[0.22em] text-slate-400">Node {index + 1}</div>
                      <div className="mt-2 text-lg font-semibold text-white">{node}</div>
                      {index < 3 ? (
                        <div className="mx-auto mt-4 h-1.5 w-16 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-400 md:absolute md:-right-8 md:top-1/2 md:mt-0 md:w-16 md:-translate-y-1/2" />
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <CodeBlock
              label="flowgraph.py"
              code={`from flowgraph import Graph, State

class ResearchState(State):
    question: str
    plan: list[str] = []
    notes: list[str] = []
    answer: str | None = None

workflow = Graph(ResearchState)
workflow.add_node("plan", create_plan)
workflow.add_node("search", web_research)
workflow.add_node("reflect", critique_progress)
workflow.add_node("answer", draft_response)

workflow.add_edge("plan", "search")
workflow.add_edge("search", "reflect")
workflow.add_conditional_edges(
    "reflect",
    should_continue,
    {
        "loop": "search",
        "done": "answer",
    },
)

app = workflow.compile(checkpoint=True, human_review=True)`}
            />
          </div>
        </section>

        <section id="ecosystem" className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
            <SectionHeading
              eyebrow="Ecosystem"
              title="Designed so the community can add integrations without touching the core."
              description="Keep the framework small and dependable while letting providers, retrievers, tools, and telemetry integrations evolve independently. A stable extension API turns the platform into an ecosystem instead of a monolith."
            />

            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-3">
                {integrationColumns.map((column) => (
                  <div key={column.title} className="rounded-[1.75rem] border border-white/10 bg-white/5 p-5 backdrop-blur-sm">
                    <h3 className="text-lg font-semibold text-white">{column.title}</h3>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {column.items.map((item) => (
                        <span key={item} className="rounded-full border border-white/10 bg-slate-950/45 px-3 py-1.5 text-sm text-slate-200">
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-[1.75rem] border border-white/10 bg-white/5 p-6 backdrop-blur-sm">
                <div className="text-xs uppercase tracking-[0.22em] text-slate-400">Extension model</div>
                <div className="mt-3 grid gap-4 md:grid-cols-3">
                  {[
                    ["1", "Implement a provider adapter", "Expose the standard model, embedding, or tool interface."],
                    ["2", "Package it independently", "Ship integrations on their own release cycle with minimal coupling."],
                    ["3", "Register + discover", "Let developers install only what they need and compose the rest."],
                  ].map(([step, title, text]) => (
                    <div key={step} className="rounded-3xl border border-white/10 bg-slate-950/45 p-5">
                      <div className="text-2xl font-semibold text-cyan-200">{step}</div>
                      <div className="mt-3 text-lg font-semibold text-white">{title}</div>
                      <p className="mt-2 text-sm leading-7 text-slate-300">{text}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="get-started" className="mx-auto max-w-7xl px-6 pb-24 lg:px-8">
          <div className="overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-cyan-400/15 via-white/5 to-fuchsia-400/15 p-8 shadow-2xl shadow-cyan-950/20 sm:p-10">
            <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
              <div className="space-y-4">
                <div className="inline-flex rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-cyan-200">
                  Get started
                </div>
                <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  Start with a clean chain API. Grow into a full agent platform.
                </h2>
                <p className="max-w-2xl text-base leading-7 text-slate-200 sm:text-lg">
                  ChainForge gives developers a standard modular foundation for LLM apps. FlowGraph unlocks the next
                  level for stateful, controllable agent workflows. Together they form a complete platform for building,
                  testing, and operating AI-native software in Python.
                </p>
              </div>

              <div className="rounded-[1.75rem] border border-white/10 bg-slate-950/60 p-6 backdrop-blur-sm">
                <div className="text-sm font-medium text-slate-300">Suggested package layout</div>
                <pre className="mt-4 overflow-x-auto text-sm leading-7 text-slate-100">
                  <code>{`pip install chainforge flowgraph

chainforge/
  models/
  prompts/
  chains/
  retrievers/
  tools/
  agents/

flowgraph/
  state/
  nodes/
  routing/
  checkpoints/`}</code>
                </pre>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 bg-slate-950/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-8 text-sm text-slate-400 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div>
            <span className="font-semibold text-white">ChainForge</span> — composable Python infrastructure for LLMs,
            RAG, agents, and controllable workflows.
          </div>
          <div className="flex flex-wrap gap-4">
            <a href="#architecture" className="transition hover:text-white">
              Architecture
            </a>
            <a href="#rag" className="transition hover:text-white">
              RAG
            </a>
            <a href="#agents" className="transition hover:text-white">
              Agents
            </a>
            <a href="#workflow" className="transition hover:text-white">
              FlowGraph
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
