export const BLOG_CONTENTS: Record<string, string> = {
  "vela-macos-notch-app-1-69-mb": `
Forget 120 MB Electron apps for a second—even **native Swift** macOS notch apps and AI-built menu-bar utilities on GitHub commonly ship as **\`5 MB\` to \`15 MB+\`** downloads.

Here is a snapshot of published GitHub Release **\`.dmg\` download sizes** for popular open-source native macOS notch apps:

| Open-Source macOS Notch App | Release Checked | Download (\`.dmg\`) |
| :--- | :--- | :--- |
| **[Vela](https://github.com/imRahul05/vela)** | \`v1.9.0\` | **\`1.69 MB\`** |
| **[Claude Island / VibeNotch](https://github.com/farouqaldori/claude-island)** | \`v1.3.2\` | \`4.22 MB\` |
| **[boring.notch](https://github.com/TheBoredTeam/boring.notch)** | \`v2.7.3\` | \`9.73 MB\` |
| **[DynamicNotch](https://github.com/jackson-storm/DynamicNotch)** | \`v1.6.5\` | \`12.20 MB\` |

*(Important caveat: this compares compressed \`.dmg\` downloads, not normalized installed footprints or identical build targets. Those are all great native Swift projects—and each makes different trade-offs around universal Intel + Apple Silicon binaries, bundled dependencies, compression format, code signing/notarization, and older macOS support. Vela is \`arm64\`-only on macOS 26+ and installs at **\`~4.2 MB\`** on disk.)*

I built **Vela**—a macOS notch companion for AI coding agents (Claude Code, Antigravity, Codex, OpenCode, Cursor) with live approvals, universal voice dictation, meeting transcription, a storage heatmap cleaner, smart clipboard with OCR, a phone companion, Now Playing, and a focus timer—and kept the **\`v1.9.0\`** download at **\`1.69 MB\`** (\`~4.2 MB\` installed).

I didn't start as a lifelong Apple ecosystem developer. I built Vela solo alongside AI coding agents, learning macOS internals as I went—asking hard questions about every megabyte, pushing back on bloat, and leaning on what modern macOS already ships.

Here is the honest Q&A breakdown of how I got the DMG from **\`4.80 MB\` down to \`1.69 MB\`**—without cutting a single feature, along with the real trade-offs that come with it.

---

## The Scoreboard: Where the Megabytes Went

| Stage | Download (\`Vela.dmg\`) | What Changed |
| :--- | :--- | :--- |
| Early builds | \`4.80 MB\` | Uncompressed \`.icns\`, unused \`1 MB\` PNG, default Swift release flags, \`zlib\` DMG |
| Asset & font diet | \`2.30 MB\` | Compressed \`AppIcon.icns\`, removed unused PNG, bundled \`RobotoMono\` \`.ttf\` fonts & misc. resource bloat |
| Compiler & linker tuning | \`2.20 MB\` | Added \`-Osize\`, \`-Xlinker -dead_strip\`, and \`strip -x\` |
| **v1.9.0 (Today)** | **\`1.69 MB\`** | Switched DMG compression from \`zlib\` (\`UDZO\`) to \`LZMA\` (\`ULMO\`) |

*(Exact v1.9.0 GitHub Release asset: \`1,694,765\` bytes; installed \`Vela.app\` size: \`~4.2 MB\`.)*

![Vela.dmg size reduction from 4.80 MB early builds down to 1.69 MB in v1.9.0](/blogs/vela-size-diet.webp)

---

## Q: Why target Apple Silicon & modern macOS instead of older setups?

**Because two separate build decisions—CPU architecture and minimum OS version—are major hidden sources of app bloat.**

- **Architecture (\`arm64\`-only vs. Universal):** Supporting Intel Macs requires shipping a universal fat binary (\`arm64\` + \`x86_64\`), which roughly **doubles** the compiled executable size—regardless of which macOS version you target.
- **Deployment target (macOS 26+ vs. older releases):** Supporting 6-to-8-year-old macOS versions forces you to bundle third-party libraries or ML models (because older releases lack modern on-device AI, neural speech, and SwiftUI APIs) and maintain compatibility shims and fallback UI code forever.

By making both choices intentionally—**\`arm64\`-only** and **macOS 26+**—Vela ships a single executable slice and delegates AI, neural speech-to-text, Vision OCR, and high-ratio disk compression to the OS, keeping them at **\`0 KB\` inside the DMG**.

---

## Q: Why is Vela 1.69 MB when even other native notch apps are 4–12+ MB?

**Because I didn't bundle third-party frameworks, an Intel binary slice, or ML models inside the app bundle.**

By writing Vela strictly in **native Swift 6 + SwiftUI + AppKit** with zero external Swift packages, the entire UI layer is already on every Mac.

For heavier capabilities, Vela leans on frameworks already built into modern macOS—so they add **\`0 KB\` to the DMG** *(note: OS-managed ML models still occupy disk space on the user's Mac once macOS downloads them)*:

- **AI & Text Cleanup (\`0 KB\` in DMG):** Apple's on-device [Foundation Models framework](https://developer.apple.com/documentation/foundationmodels) (Apple Intelligence) handles meeting summaries, natural-language notch commands, and opt-in dictation polish. Availability depends on Apple Intelligence hardware/region eligibility and model download state, so Vela checks availability at runtime and falls back cleanly when unavailable.
- **Voice-to-Text (\`0 KB\` in DMG):** macOS 26's neural [SpeechAnalyzer](https://developer.apple.com/documentation/Speech/SpeechAnalyzer) and [SpeechTranscriber](https://developer.apple.com/documentation/Speech/SpeechTranscriber) ([WWDC25 Session 277](https://developer.apple.com/videos/play/wwdc2025/277/)). The OS downloads and manages locale-specific neural assets via \`AssetInventory\` outside the app bundle—zero megabytes live in the DMG, though the models still live in OS-managed storage on disk.
- **Screenshot OCR (\`0 KB\` in DMG):** Apple \`Vision\` searches text inside copied screenshots locally.
- **Speaker Grouping (\`0 KB\` in DMG):** Rather than bundling a 200 MB Python/PyTorch neural diarization stack, Vela uses a lightweight acoustic heuristic—Apple \`Accelerate\` for RMS/DSP alongside Swift feature extraction (spectral centroid, zero-crossing rate, frequency-band energy ratios) and nearest-centroid voice clustering. It's a pragmatic size trade-off for basic speaker grouping, not a formally benchmarked neural diarizer.
- **Encryption & Integrity (\`0 KB\` in DMG):** Apple \`CryptoKit\` handles AES-256-GCM for Phone Companion relays and SHA-256 download-integrity checks for the self-updater.
- **Battery & Power (\`0 KB\` in DMG):** \`IOKit\` delivers hardware power notifications with zero polling.

![Vela runs on top of six 0 KB native macOS 26 frameworks on Apple Silicon](/blogs/vela-zero-kb-stack.webp)

When you build *with* modern macOS instead of bundling parallel runtimes, your app bundle stays tiny by default.

---

## Q: What were the biggest quick wins on app size?

Honestly? **Assets beat clever code every time.** Cutting the early \`4.80 MB\` DMG down to \`2.30 MB\` (\`-2.50 MB\` total) came primarily from three cleanups (with the remaining ~350 KB from miscellaneous cleaned resources and DMG overhead):

1. **Icon & PNG cleanup (\`~2.0 MB\` saved):** My original \`AppIcon.icns\` was \`1.7 MB\`, and an unused \`VelaIcon.png\` (\`1.0 MB\`) was still sitting in \`Resources/\`. Compressing the icon to \`669 KB\` and deleting the unused PNG cut the DMG nearly in half in five minutes.
2. **Dropping bundled fonts (\`154 KB\` saved):** I had two \`RobotoMono\` \`.ttf\` files bundled just for two secondary windows, while the rest of the notch already used macOS's native **SF Mono** (\`.system(..., design: .monospaced)\`). Switching those two windows to SF Mono saved \`154 KB\`, removed startup font registration I/O, and made the whole app look more cohesive.
3. **Zero animation assets (\`0 KB\`):** The full-notch liquid battery fill, concave notch ears, and live voice waveforms are pure SwiftUI vector \`Shape\`s—no Lottie files, no GIFs, no videos.

---

## Q: What compiler and build-script flags actually moved the needle?

Once the obvious asset bloat was gone, three small flags in \`scripts/build-app.sh\` did the heavy lifting:

\`\`\`bash
# 1. Optimize Swift for binary size + drop unreachable code at link time
swift build -c release -Xswiftc -Osize -Xlinker -dead_strip

# 2. Strip local/debug symbols while keeping crash logs readable
strip -x Vela.app/Contents/MacOS/Vela Vela.app/Contents/MacOS/vela-notify
\`\`\`

- **\`-Xswiftc -Osize\`**: Tells Swift to favor smaller machine code over aggressive loop unrolling and inlining. For a UI/menubar app, you don't lose any perceptible speed.
- **\`-Xlinker -dead_strip\`**: Tells Apple's linker to trace everything reachable from app launch and throw away unused helper symbols before sealing the binary.
- **\`strip -x\`**: Removes local symbol tables while keeping enough symbols so macOS crash reports stay human-readable. *(I intentionally skipped full \`strip\`—saving 40 KB isn't worth unreadable stack traces when debugging a real bug.)*

My tiny Now Playing helper (\`VelaNowPlaying.dylib\`) gets the exact same treatment with \`clang -Os -Wl,-dead_strip\` + \`strip -x\`.

---

## Q: How did one word drop the download by another ~23%?

In \`scripts/build-dmg.sh\`, I switched macOS's \`hdiutil\` compression format from \`UDZO\` to **\`ULMO\`**:

\`\`\`bash
hdiutil create \\
  -volname "Vela" \\
  -srcfolder "$STAGING_DIR" \\
  -ov \\
  -format ULMO \\
  "$DMG_PATH"
\`\`\`

### Quick Glossary: What do \`UDZO\` and \`ULMO\` actually mean?

Both are Apple's 4-letter disk-image format codes inside macOS's built-in \`hdiutil\` tool (run \`man hdiutil\` in Terminal to see all of them):

| Format | Stands For | Compression | Trade-off |
| :--- | :--- | :--- | :--- |
| **\`UDZO\`** | **UDIF zlib-compressed image** | \`zlib\` (DEFLATE) | Fast to pack and works on ancient macOS versions, but larger downloads. |
| **\`ULMO\`** | **UDIF LZMA-compressed image** | \`LZMA\` | **~20–30% smaller** DMG downloads; natively supported on macOS 10.15+ (slightly slower to build, negligible mount difference on Apple Silicon). |

That single word change took Vela's tuned \`2.20 MB\` DMG down to **\`1.69 MB\`** (\`~23%\` smaller on this build, and often up to ~30% on larger bundles). Since I already target modern macOS, there's zero reason to stay on \`UDZO\`.

---

## Q: How do you pack 11+ plugins without turning idle CPU into a furnace?

Small disk size means nothing if the app drains your battery. I followed four strict rules:

1. **Dormant-by-default plugins:** Every built-in plugin compiles into the native Swift binary, toggled by a tiny \`~1 KB\` JSON file. When a plugin is off, it mounts **zero views, zero timers, and zero background tasks** (\`0%\` CPU).
2. **Mount only what's on screen:** When the notch is collapsed, I don't keep the expanded hub hidden at \`opacity: 0\` in the view tree—only the active display mode is mounted.
3. **Event-driven over polling:** Battery state (\`IOKit\`) and global shortcuts (Carbon \`RegisterEventHotKey\`) consume \`0%\` CPU until macOS fires an event.
4. **Sleep & Low-Power Mode aware:** Background PR/meeting checks pause automatically when the screen sleeps and back off when macOS Low Power Mode is on. Timelines pause when hidden, and artwork is downsampled off the main thread.

---

## Known Trade-offs & What's Next

Keeping a solo open-source Mac app this lean comes with honest trade-offs I want to be transparent about:

- **Code signing, notarization, and updater trust:** Vela currently ships with ad-hoc signing (\`codesign --sign -\`) rather than an Apple Developer ID certificate and notarization, and the self-updater fetches both the DMG and its SHA-256 checksum from the same GitHub Release. A same-channel SHA-256 verifies download integrity against corruption—not publisher authenticity against a compromised release channel. Moving to Developer ID signing, notarization, and cryptographically signed updates (e.g., EdDSA) is the next real security milestone.
- **Heuristic speaker grouping:** The lightweight \`Accelerate\` + Swift clustering pass avoids a 200 MB model dependency, but it has not been formally benchmarked on overlapping speech, similar voices, or noisy rooms.
- **DMG size vs. total footprint:** \`1.69 MB\` is the compressed installer download; installed \`Vela.app\` is \`~4.2 MB\`, plus any OS-managed speech or Apple Intelligence assets macOS caches separately.

---

## The Takeaway

You don't need years of macOS experience to ship a featherweight Mac app—especially when you pair curiosity with AI coding agents and actually audit what they build. Just stick to a simple checklist:

1. **Be deliberate about architecture & OS target** (\`arm64\`-only + native SwiftUI, Vision, Speech, CryptoKit, FoundationModels).
2. **Audit your \`Resources/\` folder** before touching compiler flags.
3. **Build with \`-Osize\`, \`-dead_strip\`, and \`strip -x\`** (keep crash logs readable!).
4. **Pack your DMG with \`-format ULMO\`**.
5. **Keep idle work at zero**—only run timers, views, and listeners when the user actually needs them.

The result: a full AI developer hub, voice dictation tool, meeting transcriber, and disk cleaner that downloads in **\`1.69 MB\`** (\`~4.2 MB\` installed)—faster than a single high-res screenshot.

---

## Further Reading & Official Docs

- **Apple Developer — [Foundation Models framework](https://developer.apple.com/documentation/foundationmodels):** Official guide to Apple Intelligence's on-device \`SystemLanguageModel\` and \`LanguageModelSession\`.
- **Apple Developer — [SpeechAnalyzer](https://developer.apple.com/documentation/Speech/SpeechAnalyzer) & [SpeechTranscriber](https://developer.apple.com/documentation/Speech/SpeechTranscriber):** macOS 26's modular on-device neural speech-to-text APIs ([WWDC25 Session 277](https://developer.apple.com/videos/play/wwdc2025/277/)).
- **Apple Developer — [Reducing your app's size](https://developer.apple.com/documentation/xcode/reducing-your-app-s-size):** Apple's official guide to asset thinning, binary optimization, and cutting bundle bloat.
- **macOS \`hdiutil(1)\` Reference — [UDZO vs. ULMO disk image formats](https://keith.github.io/xcode-man-pages/hdiutil.1.html):** Full list of \`hdiutil\` \`-format\` codes (\`UDZO\` zlib vs. \`ULMO\` LZMA); also available offline via \`man hdiutil\` in Terminal.
`,
  "shortlist-local-first-job-match": `
Most "AI job tools" want your resume on their server, an account, and an API key. **Shortlist** goes the other way: it is a free Chrome extension that reads the job page you are on, scores your resume against it, tailors your resume and cover letter, and autofills the application — **entirely inside the browser**. No sign-in, no API keys, no backend.

\`\`\`iso:shortlist
\`\`\`

## Watch It Work

Thirty seconds with the real extension on an example job page: the score card opens at **69%**, confirming a skill with **"I have this"** lifts it to **78%**, the Resume Studio highlights the job's skills, and Autofill fills the application form.

\`\`\`video:shortlist-launch
\`\`\`

## How a Job Gets Scored

When you open a posting on LinkedIn, Indeed, Naukri, Greenhouse, Lever, Workday and many more, a content script reads the job straight from the page's DOM: **schema.org \`JobPosting\` data first**, then site-specific selectors, then a text-density heuristic. Text you select on the page overrides all of these.

The background service worker then scores it against the resume stored in \`chrome.storage.local\`, sets the toolbar badge, and a floating score card appears on the page. Press **Alt+J** for the full report in the side panel.

## A Deterministic, Explainable Score

The match score uses **no AI**. Same resume + same job = same score, every time.

\`\`\`mermaid
flowchart LR
    JD["Job text"] --> SK["~250 skills with aliases<br/>must-have · important · nice-to-have"]
    RES["Your resume"] --> HAVE["Your skills<br/>direct · implied · related"]
    SK --> S["Skills 55%"]
    HAVE --> S
    JD --> E["Experience 15%"]
    JD --> K["Keywords 15%"]
    JD --> T["Title 10%"]
    JD --> D["Education 5%"]
    S --> SCORE["Weighted score<br/>capped if must-haves are missing"]
    E --> SCORE
    K --> SCORE
    T --> SCORE
    D --> SCORE

    classDef indigo fill:#4f46e5,stroke:#4338ca,color:#ffffff,stroke-width:2px
    classDef teal fill:#0d9488,stroke:#0f766e,color:#ffffff,stroke-width:2px
    classDef emerald fill:#10b981,stroke:#059669,color:#0f172a,stroke-width:2px

    class JD,RES indigo
    class SK,HAVE,S,E,K,T,D teal
    class SCORE emerald
\`\`\`

- **Skills:** about 250 skills with aliases, weighted by which section of the job they appear in. Knowing Next.js implies React; related skills in the same family earn partial credit.
- **Experience:** years are computed from your resume's date ranges (\`Sep 2025 – Present\`, \`2025-09\`, \`Since …\`).
- **Must-haves matter:** each missing must-have **caps** the score, so a keyword-stuffed resume can't fake a strong match.

## AI Is Optional — and Stays on Your Device

For writing help (summary, bullet rewrites, cover letters, application answers), Shortlist uses **Chrome's built-in Gemini Nano** through the Prompt API. It runs locally, needs no key, and **never changes the deterministic score**. If the model isn't available, Shortlist falls back to rule-based tools and templates.

Prompts tell the model never to invent employers, dates, metrics or skills, and AI bullet rewrites are shown as a **diff you accept or reject line by line**.

## Privacy by Architecture

Your resume, profile, history and drafts live in \`chrome.storage.local\` on your device. There is **no Shortlist server**, and the extension makes no network requests of its own — data only leaves your browser when you submit an application to a job site. **Profile → Delete all my data** removes everything.

Try it at **[shortliistt.vercel.app](https://shortliistt.vercel.app)** or read the source on **[GitHub](https://github.com/imRahul05/shortliistt)**.
`,
  "asha-saathi-voice-ai-architecture": `
Built for **Build with Agora, Bengaluru (Track 5: Voice AI for Bharat)**, **ASHA Saathi** is a multilingual voice assistant in Hindi, Kannada, and English designed for frontline ASHA health workers. Instead of navigating complex mobile forms during home visits, workers speak naturally to log antenatal care (ANC) vitals and escalate high-risk cases.

## Voice-to-Tool Architecture

ASHA Saathi connects low-latency browser audio to a Next.js backend on Vercel through **Model Context Protocol (MCP)** tools. The voice layer handles speech and dialogue, while every clinical calculation and database write runs through \`/api/mcp\`.

\`\`\`mermaid
flowchart LR
    A["Browser (Mic and Speaker)"] --> B["Agora RTC"]
    B --> C["Agora Conversational AI (Deepgram STT + GPT-4o-mini + Murf Falcon TTS)"]
    C -->|"Tool Calls over MCP"| D["Next.js / Vercel (/api/mcp)"]
    D --> E["Neon Postgres"]
    D --> F["ICMR Rules (lib/rules/anc.v1.ts)"]

    classDef teal fill:#0d9488,stroke:#0f766e,color:#ffffff,stroke-width:2px
    classDef indigo fill:#4f46e5,stroke:#4338ca,color:#ffffff,stroke-width:2px
    classDef amber fill:#f59e0b,stroke:#d97706,color:#0f172a,stroke-width:2px
    classDef emerald fill:#10b981,stroke:#059669,color:#0f172a,stroke-width:2px
    classDef violet fill:#8b5cf6,stroke:#7c3aed,color:#ffffff,stroke-width:2px

    class A,B teal
    class C indigo
    class D amber
    class E emerald
    class F violet
\`\`\`

- **Voice & Dialogue:** Agora RTC, Agora Conversational AI, Deepgram STT, GPT-4o-mini, and Murf Falcon TTS.
- **Backend & Data:** Next.js on Vercel (\`/api/mcp\`), Zod schema validation, and Neon Postgres.

## Deterministic Risk & Two-Step Alerts

A core design rule in ASHA Saathi is that **the LLM never decides clinical risk**. Every incoming payload is validated with **Zod** and evaluated by deterministic, unit-tested TypeScript rules in \`lib/rules/anc.v1.ts\` based on ICMR guidance—such as flagging \`BP >= 140/90\`.

\`\`\`mermaid
flowchart TD
    A["Voice Input Vitals"] --> B["Zod Input Validation"]
    B --> C["Deterministic Rules (BP >= 140/90)"]
    C --> D["draftAlert Tool"]
    D -->|"Spoken Confirmation"| E["Atomic sendAlert Tool"]
    E --> F["Telegram"]
    F -->|"Fallback"| G["WhatsApp"]
    G -->|"Fallback"| H["SMS"]

    classDef indigo fill:#4f46e5,stroke:#4338ca,color:#ffffff,stroke-width:2px
    classDef amber fill:#f59e0b,stroke:#d97706,color:#0f172a,stroke-width:2px
    classDef coral fill:#f43f5e,stroke:#e11d48,color:#ffffff,stroke-width:2px
    classDef teal fill:#0d9488,stroke:#0f766e,color:#ffffff,stroke-width:2px
    classDef emerald fill:#10b981,stroke:#059669,color:#0f172a,stroke-width:2px

    class A,B indigo
    class C amber
    class D,E coral
    class F,G,H teal
\`\`\`

When a high-risk reading is detected, doctor notifications follow a two-step safeguard: \`draftAlert\` summarizes the case for the health worker, waits for explicit spoken confirmation, and only then executes an atomic \`sendAlert\` across a **Telegram -> WhatsApp -> SMS** fallback chain.
`,
  "rhl-ai-agentic-tooling-monorepo": `
Developer tooling repositories often blur the line between runtime CLI code, starter templates, and AI prompts. **RHL AI** solves this with a structured monorepo that strictly separates executable npm packages from reusable agent skills and project templates.

## Monorepo Architecture

The workspace is orchestrated by **Turborepo** and **pnpm workspaces**, enforced with **strict TypeScript**, and versioned independently using **Changesets**.

\`\`\`mermaid
flowchart TD
    Root["RHL AI Monorepo (Turborepo + pnpm + Changesets)"] --> Pkg["Executable Packages (packages/@rhl-ai/*)"]
    Root --> Skills["AI Knowledge Artifacts (skills/*/SKILL.md)"]
    Root --> Tpl["Starter Templates (templates/*)"]

    Pkg --> P1["cli"]
    Pkg --> P2["skills"]
    Pkg --> P3["scaffold"]
    Pkg --> P4["utils"]

    Skills --> S1["code-reviewer"]
    Skills --> S2["pr-description-writer"]

    Tpl --> T1["nextjs"]
    Tpl --> T2["react"]
    Tpl --> T3["node"]

    classDef indigo fill:#4f46e5,stroke:#4338ca,color:#ffffff,stroke-width:2px
    classDef teal fill:#0d9488,stroke:#0f766e,color:#ffffff,stroke-width:2px
    classDef violet fill:#8b5cf6,stroke:#7c3aed,color:#ffffff,stroke-width:2px
    classDef amber fill:#f59e0b,stroke:#d97706,color:#0f172a,stroke-width:2px
    classDef emerald fill:#10b981,stroke:#059669,color:#0f172a,stroke-width:2px

    class Root indigo
    class Pkg,P1,P2,P3,P4 teal
    class Skills,S1,S2 violet
    class Tpl,T1,T2,T3 amber
\`\`\`

- **Executable Packages:** \`packages/@rhl-ai/cli\`, \`skills\`, \`scaffold\`, and \`utils\` contain all compiled TypeScript runtime logic.
- **Agent Skills:** \`skills/*/SKILL.md\` (including \`code-reviewer\` and \`pr-description-writer\`) live as plain, portable Markdown artifacts rather than coupled package code.
- **Starter Templates:** \`templates/nextjs\`, \`templates/react\`, and \`templates/node\` hold clean baseline setups.

## Scaffolding & Data Flow

Running \`npx @rhl-ai/cli\` gives developers a fast path to both project bootstrapping and agent skill installation without pulling unnecessary build dependencies.

\`\`\`mermaid
flowchart LR
    Dev["Developer Terminal"] -->|"npx @rhl-ai/cli"| CLI["@rhl-ai/cli"]
    CLI --> Scaf["@rhl-ai/scaffold + @rhl-ai/utils"]
    CLI --> SkillPkg["@rhl-ai/skills"]
    Scaf --> OutApp["Production Starter (Next.js / React / Node)"]
    SkillPkg --> OutSkill["Installed SKILL.md Workflows"]

    classDef indigo fill:#4f46e5,stroke:#4338ca,color:#ffffff,stroke-width:2px
    classDef teal fill:#0d9488,stroke:#0f766e,color:#ffffff,stroke-width:2px
    classDef amber fill:#f59e0b,stroke:#d97706,color:#0f172a,stroke-width:2px
    classDef emerald fill:#10b981,stroke:#059669,color:#0f172a,stroke-width:2px

    class Dev indigo
    class CLI,Scaf,SkillPkg teal
    class OutApp amber
    class OutSkill emerald
\`\`\`

Because Changesets tracks packages independently, updating a \`SKILL.md\` prompt or tweaking \`templates/nextjs\` never forces an unrelated release across the rest of the toolchain.
`,
  "benefitlens-rag-document-intelligence": `
Insurance policies and employee benefits packets bury crucial coverage rules inside multi-column PDFs, DOCX files, and scanned images. **BenefitLens** turns those dense files into structured, searchable knowledge where every answer links back to exact source text.

## Document Ingestion Pipeline

Files enter through a **Next.js** drag-and-drop uploader backed by **TanStack Query** long-polling logs so users see real-time parsing progress. Next.js API routes hand the document to **LlamaParse** for high-fidelity Markdown and table extraction before a sliding-window chunker splits it into **1,000-character chunks with 200-character overlap**.

\`\`\`mermaid
flowchart LR
    UI["Next.js Uploader (TanStack Query Logs)"] --> API["Next.js API Routes"]
    API --> LP["LlamaParse (Markdown + Tables)"]
    LP --> Chunker["Sliding-Window Chunker (1,000 chars / 200 overlap)"]
    Chunker --> DB["PostgreSQL via Prisma (Cache + Chunk Refs)"]
    Chunker --> VS["OpenAI Vector Store (File Batches API)"]

    classDef indigo fill:#4f46e5,stroke:#4338ca,color:#ffffff,stroke-width:2px
    classDef teal fill:#0d9488,stroke:#0f766e,color:#ffffff,stroke-width:2px
    classDef amber fill:#f59e0b,stroke:#d97706,color:#0f172a,stroke-width:2px
    classDef emerald fill:#10b981,stroke:#059669,color:#0f172a,stroke-width:2px
    classDef violet fill:#8b5cf6,stroke:#7c3aed,color:#ffffff,stroke-width:2px

    class UI,API indigo
    class LP,Chunker amber
    class DB emerald
    class VS violet
\`\`\`

- **Dual Storage:** **PostgreSQL via Prisma** caches parsed metadata and exact chunk references, while **OpenAI Vector Store** (via the **File Batches API**) indexes embeddings for semantic retrieval.

## Citation-Grounded RAG Chat

When a user asks a benefits question, **OpenAI File Search** retrieves matching passages from the Vector Store and synthesizes a concise answer.

\`\`\`mermaid
flowchart LR
    Q["User Question"] --> RAG["OpenAI File Search RAG"]
    RAG --> Match["Resolve Chunk IDs in PostgreSQL"]
    Match --> Ans["Answer Linked to Exact Source Chunks"]

    classDef teal fill:#0d9488,stroke:#0f766e,color:#ffffff,stroke-width:2px
    classDef violet fill:#8b5cf6,stroke:#7c3aed,color:#ffffff,stroke-width:2px
    classDef coral fill:#f43f5e,stroke:#e11d48,color:#ffffff,stroke-width:2px
    classDef emerald fill:#10b981,stroke:#059669,color:#0f172a,stroke-width:2px

    class Q teal
    class RAG violet
    class Match emerald
    class Ans coral
\`\`\`

Instead of unverified summaries, the UI resolves each returned reference against PostgreSQL and renders answers directly linked back to the underlying policy chunks.
`,
  "reducing-frontend-api-boilerplate-openapi-orval": `

Recently, while working across both backend and frontend stacks (NestJS, Next.js, and TypeScript), I explored OpenAPI and Orval more deeply. After using it on a real project, I realized how much repetitive work we still do manually—even with AI assistance.

Many of us spend time creating API clients, maintaining TypeScript types, updating React Query hooks, fixing mismatches between frontend and backend contracts, and regenerating the same code patterns repeatedly. AI can help generate this code, but we're still burning time, attention, and tokens producing artifacts that can be generated automatically.

So the question became:

> If the backend already knows the API contract, why should the frontend rewrite it?

## The Traditional Approach

A backend endpoint is created:

\`\`\`http
GET /api/users/:id
\`\`\`

The frontend then manually creates:

- TypeScript interfaces
- API functions
- React Query hooks
- Validation logic
- Error handling wrappers

\`\`\`mermaid
flowchart LR
    A[Backend API] --> B[Developer]
    B --> C[Create Types]
    C --> D[Create API Client]
    D --> E[Create Hooks]
    E --> F[Use in UI]
\`\`\`

For every API change:

\`\`\`mermaid
flowchart TD
    A[Backend Changes DTO] --> B[Update Docs]
    B --> C[Frontend Updates Types]
    C --> D[Frontend Updates API Calls]
    D --> E[Frontend Updates Hooks]
    E --> F[Test Everything]
\`\`\`

This works, but it introduces several problems:

- Duplicate definitions
- Human error
- Type mismatches
- Maintenance overhead
- Increased review complexity
- AI-generated boilerplate that eventually needs maintenance

## The Hidden Cost

Imagine a simple User DTO.

Backend:

\`\`\`ts
export class UserDto {
  id: string;
  name: string;
  email: string;
}
\`\`\`

Frontend:

\`\`\`ts
type User = {
  id: string;
  name: string;
  email: string;
};
\`\`\`

Now multiply that by:

- Users
- Claims
- Encounters
- Providers
- Reports
- Roles
- Permissions

In large applications, hundreds of DTOs start existing in two places.

Eventually they drift.

The backend becomes:

\`\`\`ts
givenName: string;
\`\`\`

while the frontend still expects:

\`\`\`ts
name: string;
\`\`\`

The bug isn't discovered until runtime.

## Enter OpenAPI

OpenAPI becomes the contract between backend and frontend.

Instead of documenting APIs manually, the backend generates a machine-readable specification.

\`\`\`mermaid
flowchart LR
    A[NestJS Controllers]
    --> B[Swagger/OpenAPI]
    --> C[openapi.json]
\`\`\`

The backend becomes the single source of truth.

## Enter Orval

Orval consumes the OpenAPI specification and generates:

- TypeScript types
- API clients
- React Query hooks
- Request/response contracts

Automatically.

\`\`\`mermaid
flowchart LR
    A[openapi.json]
    --> B[Orval]

    B --> C[Types]
    B --> D[API Clients]
    B --> E[React Query Hooks]

    C --> F[Frontend]
    D --> F
    E --> F
\`\`\`

Instead of writing:

\`\`\`ts
const response = await fetch("/api/users/123");
\`\`\`

You get:

\`\`\`ts
const user = await getUser("123");
\`\`\`

With full type safety and autocomplete.

## Real-World Workflow

What used to look like this:

\`\`\`mermaid
flowchart TD
    A[Backend Endpoint]
    --> B[Write Documentation]

    B --> C[Create TS Types]

    C --> D[Create API Client]

    D --> E[Create React Query Hook]

    E --> F[Consume in UI]
\`\`\`

Now becomes:

\`\`\`mermaid
flowchart TD
    A[Backend Endpoint]
    --> B[OpenAPI]

    B --> C[Orval]

    C --> D[Generated Types]

    C --> E[Generated API Client]

    C --> F[Generated Hooks]

    D --> G[Frontend]

    E --> G

    F --> G
\`\`\`

Much less manual work.

Much less duplication.

Much less room for mistakes.

## Better Developer Experience

One thing I noticed is that even when using AI tools, we repeatedly ask for:

- API clients
- Types
- React Query hooks
- Request models
- Response models

These are deterministic outputs.

They're not business logic.

They're generated artifacts.

Using AI to repeatedly generate them is solving the wrong problem.

Instead:

\`\`\`mermaid
flowchart LR
    A[Backend Contract]
    --> B[OpenAPI]
    --> C[Orval]
    --> D[Generated Code]
\`\`\`

Developers can focus on:

- Product features
- Business rules
- User experience
- Architecture decisions

instead of boilerplate.

## Example

Backend:

\`\`\`ts
 @Get(':id')
findOne(): UserDto {}
\`\`\`

OpenAPI:

\`\`\`yaml
/users/{id}:
  get:
\`\`\`

Orval generates:

\`\`\`ts
export const getUser = (
  id: string
) => Promise<User>;
\`\`\`

And possibly:

\`\`\`ts
export const useGetUser = (
  id: string
);
\`\`\`

Frontend usage:

\`\`\`ts
const { data } = useGetUser(userId);
\`\`\`

No manual client.

No manual types.

No manual hooks.

## Benefits

### Type Safety

Frontend and backend stay aligned.

### Faster Development

Less boilerplate.

### Easier Refactoring

Backend changes are reflected immediately.

### Better Reviews

Review business logic instead of generated code.

### Consistency

Every API follows the same pattern.

### Lower Maintenance Cost

One source of truth.

### Better Onboarding

New developers can understand APIs through OpenAPI documentation.

### Reduced AI Dependency

Generate code once from contracts instead of repeatedly prompting for boilerplate.

## Final Thoughts

OpenAPI and Orval don't eliminate frontend work.

They eliminate repetitive frontend work.

The UI still needs to be designed.

Business logic still needs to be implemented.

Architecture still matters.

But API contracts, types, and client generation are solved problems.

If the backend already knows the shape of the API, letting tools generate the client layer is a cleaner, safer, and more maintainable approach.

The more APIs your application grows to support, the more valuable this pattern becomes.
`,
  "strangler-fig-pattern-system-evolution": `

While working on improving the robustness of a backend service recently, I came across an interesting architecture pattern called the **Strangler Fig Pattern**.

The idea behind it is surprisingly simple but extremely practical for real-world systems.

Instead of rewriting an entire system from scratch, you **gradually replace parts of it over time**.

## The Problem with Big Rewrites

When systems grow large, rewriting them completely is risky:

- Long development cycles
- High chance of introducing new bugs
- Business features get blocked during migration
- Deployment risk increases

Many companies have learned the hard way that **big rewrites often fail**.

This is where the Strangler Fig Pattern becomes useful.

## Where the Name Comes From

The pattern is inspired by the **strangler fig tree**.

A strangler fig grows around an existing tree and slowly replaces it over time. Eventually the original tree disappears, leaving only the new one.

Software systems can evolve in a similar way.

## How the Pattern Works

Instead of replacing the system completely, you introduce a **new layer around the existing system**.

\`\`\`mermaid
flowchart TD
    Clients --> Gateway
    Gateway --> LegacySystem[Legacy System]
\`\`\`

Then gradually move functionality into new services.

\`\`\`mermaid
flowchart TD
    Clients --> Gateway
    Gateway --> NewService[New Service]
    Gateway --> LegacySystem[Legacy System]
\`\`\`

Over time, more functionality moves to the new system until the legacy component can be removed.

\`\`\`mermaid
flowchart TD
    Clients --> Gateway
    Gateway --> NewSystem[New System]
\`\`\`

The key advantage is that the system **keeps working during the entire migration**.

## Where the Pattern is Used

The Strangler Fig Pattern is commonly used when:

- Migrating **monoliths to microservices**
- Moving **on-premise systems to the cloud**
- Replacing **legacy enterprise systems**
- Gradually modernizing large platforms

Many large companies use similar approaches when evolving their architectures.

## A Simple Example

Imagine a legacy backend service responsible for encryption.

Instead of replacing it directly, you can introduce a **gateway service**:

\`\`\`mermaid
flowchart TD
    Gateway --> PhiEncryptionService[Legacy Encryption Service]
\`\`\`

Later you can add a new implementation:

\`\`\`mermaid
flowchart TD
    Gateway --> NewEncryptionService[New Encryption Service]
    Gateway --> PhiEncryptionService[Legacy Encryption Service]
\`\`\`

Eventually the legacy service can be removed entirely.

\`\`\`mermaid
flowchart TD
    Gateway --> NewEncryptionService[New Encryption Service]
\`\`\`

## Why This Approach Works

The pattern provides several advantages:

- Reduced migration risk
- Incremental improvements
- Continuous system availability
- Easier rollback if something fails
- Smaller, manageable changes

Most importantly, teams can **modernize systems without stopping development**.

## Final Thoughts

One interesting part about learning system design is realizing that many things we do during refactoring or architecture improvements already resemble known patterns.

The Strangler Fig Pattern is a great example of this — a simple concept that enables **safe and gradual system evolution**.

If you're working with large or legacy systems, this pattern is definitely worth knowing.
`,
  "github-whatsapp-notifications": `

While working on several repositories, I noticed that I was receiving **many GitHub email notifications** for things like PR reviews, assignments, and CI failures.

Checking emails or switching to GitHub repeatedly was interrupting the workflow.

So I thought of a simple idea:  
**What if GitHub notifications came directly to WhatsApp?**

This small automation turned out to be surprisingly useful.

## The Idea

Instead of relying on email notifications, we can connect **GitHub Webhooks** to a small backend service that sends messages through **Twilio's WhatsApp API**.

\`\`\`mermaid
flowchart LR
    GitHub --> Webhook
    Webhook --> Server
    Server --> Twilio
    Twilio --> WhatsApp
\`\`\`

Whenever something happens in the repository, GitHub sends an event to the webhook, and the backend forwards the message to WhatsApp.

## Events We Can Track

Using GitHub Webhooks we can track several useful events:

- Pull Request assigned
- Pull Request review requested
- Pull Request approved
- Pull Request merged
- CI workflow failures

Each event can trigger a WhatsApp message.

\`\`\`mermaid
flowchart TD
    PRAssigned[PR Assigned] --> Notification
    ReviewRequested[Review Requested] --> Notification
    PRMerged[PR Merged] --> Notification
    CI[CI Failed] --> Notification
    Notification --> WhatsApp
\`\`\`

## Basic Architecture

The system itself is very lightweight.

\`\`\`mermaid
flowchart TD
    Developer --> GitHub
    GitHub --> WebhookEndpoint
    WebhookEndpoint --> NodeServer
    NodeServer --> TwilioAPI
    TwilioAPI --> WhatsApp
\`\`\`

The server simply receives webhook payloads and sends a formatted message.

## Example Message

A typical WhatsApp notification might look like this:

\`\`\`
👀 PR Review Requested

Reviewer: imRahul05

Fix authentication bug

https://github.com/org/repo/pull/42
\`\`\`

This makes it much easier to quickly check important updates without opening GitHub.

## Why This Helps

This small automation improves workflow in several ways:

- Faster awareness of PR updates
- No need to constantly check GitHub
- Less email clutter
- Quick mobile notifications

Instead of checking multiple tools, everything appears directly in WhatsApp.

## Tech Stack Used

The implementation is quite simple:

- **Node.js**
- **GitHub Webhooks**
- **Twilio WhatsApp API**
- **Vercel Serverless Functions**

The backend simply listens for GitHub events and forwards them to WhatsApp.

## Turning It Into an npm Package

After using this setup for a while, I realized the idea could be useful for other developers too.

Instead of requiring everyone to manually build the webhook server, I turned the project into a small **npm scaffolding package** that generates a ready-to-run GitHub → WhatsApp notifier.

Now you can create your own bot in seconds.

### Quick Start

\`\`\`bash
npx create-github-whatsapp-notifier my-bot
cd my-bot
npm install
cp .env.example .env
npm start
\`\`\`

After generating the project, you only need to:

1. Add your **Twilio credentials** in \`.env\`
2. Map **GitHub usernames to WhatsApp numbers**
3. Add the **GitHub webhook URL**

That's it — the bot will start sending repository updates directly to WhatsApp.

You can check the package here:

[create-github-whatsapp-notifier on npm](https://www.npmjs.com/package/create-github-whatsapp-notifier)

## Final Thoughts

Receiving GitHub notifications on WhatsApp turned out to be a simple but effective way to keep track of PR activity without constantly switching tools.

What started as a small personal automation eventually turned into a reusable tool that anyone can set up in seconds.
`,
  "blocking-script-injection-with-csp": `

While working on a security task, I wondered:

**What actually prevents a malicious script from running if it gets injected into a web app?**

The answer is **Content Security Policy (CSP)**.

CSP is a browser security feature that allows scripts to run **only from trusted sources**.

## Without CSP

If an attacker injects a script, the browser may execute it.

\`\`\`mermaid
flowchart LR
    Attacker --> InjectedScript
    InjectedScript --> Browser
    Browser --> App
\`\`\`

## With CSP

With CSP enabled, the browser checks whether the script source is allowed.

\`\`\`mermaid
flowchart LR
    Attacker --> InjectedScript
    InjectedScript --> Browser
    Browser --> CSPPolicy
    CSPPolicy -->|Blocked| Script
\`\`\`

If the script is not from a trusted source, the browser **refuses to execute it**.

## Example CSP Header

\`\`\`ts
export const headers = {
  "Content-Security-Policy": "script-src 'self'"
}
\`\`\`

This means:

- Only scripts from the **same domain** are allowed
- Injected scripts from external sources are **blocked**

## Why It Matters

CSP adds an extra layer of protection against **XSS (Cross-Site Scripting)** attacks.

Even if a script somehow gets injected into the page, the browser will **not run it unless it matches the policy**.

Sometimes security improvements are not complex —  
they're just about **configuring the browser correctly**.
`,
};
