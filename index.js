import "dotenv/config";
import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { PERSON_PROFILE_SCHEMA } from "./schema/personSchema.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const RESPONSES_MODEL = process.env.OPENAI_RESPONSES_MODEL || "o4-mini";
const MAX_OUTPUT_TOKENS = Number(process.env.OPENAI_MAX_OUTPUT_TOKENS) || 8000;
const WEBSEARCH_MODEL = process.env.OPENAI_WEBSEARCH_MODEL || "o4-mini";
const MIN_SOURCES = Number(process.env.MIN_SOURCES || 6);
const FALLBACK_MODEL = process.env.OPENAI_FALLBACK_MODEL || WEBSEARCH_MODEL;

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const validate = ajv.compile(PERSON_PROFILE_SCHEMA);
function validatePersonProfile(profile) {
  const valid = validate(profile);
  return { valid, errors: valid ? undefined : validate.errors };
}

// Counts how many files are in a given folder (non-recursive).
export async function readFolder(folderName) {
  const folderPath = join(__dirname, folderName);
  try {
    const entries = await readdir(folderPath, { withFileTypes: true });
    const fileCount = entries.filter((e) => e.isFile()).length;
    return fileCount;
  } catch (err) {
    if (err && err.code === "ENOENT") {
      throw new Error(`Folder not found: ${folderPath}`);
    }
    throw err;
  }
}

export async function getFirstFileInFolder(folderName) {
  const folderPath = join(__dirname, folderName);
  const entries = await readdir(folderPath, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();
  if (files.length === 0) throw new Error(`No files found in ${folderPath}`);
  const fileName = files[0];
  return { folderPath, fileName, absolutePath: join(folderPath, fileName) };
}

export async function getNFilesInFolder(folderName, n) {
  const folderPath = join(__dirname, folderName);
  const entries = await readdir(folderPath, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();
  const take = Math.max(0, Math.min(Math.floor(n) || 0, files.length));
  return files.slice(0, take).map((fileName) => ({
    folderPath,
    fileName,
    absolutePath: join(folderPath, fileName),
  }));
}

export async function extractPersonFields(filePath) {
  console.log("Extracting Base Info From file = ", filePath);
  const raw = await readFile(filePath, "utf8");
  const data = JSON.parse(raw);
  const aboutSection = Array.isArray(data.content)
    ? data.content.find(
        (c) =>
          typeof c?.header === "string" && c.header.toLowerCase() === "about"
      )
    : undefined;
  const aboutText = aboutSection?.content ?? "";

  return {
    name: data.name ?? "",
    profession: data.profession ?? "",
    image: data.image ?? "",
    social_links: Array.isArray(data.social_links) ? data.social_links : [],
    birthday: data.birthday ?? "",
    birth_sign: data.birth_sign ?? "",
    birthplace: data.birthplace ?? "",
    age: data.age ?? "",
    about: aboutText,
  };
}

export function printKeyIsValue(summary) {
  const printable = {
    name: summary.name,
    profession: summary.profession,
    image: summary.image,
    social_links: summary.social_links.join(", "),
    birthday: summary.birthday,
    birth_sign: summary.birth_sign,
    birthplace: summary.birthplace,
    age: summary.age,
    about: summary.about,
  };

  for (const [key, value] of Object.entries(printable)) {
    if (key.toLowerCase() === "about") {
      const firstAlpha = (String(value).match(/[A-Za-z]/) || [
        "",
      ])[0].toLowerCase();
      const vowels = new Set("aeiou");
      const connector = vowels.has(firstAlpha) ? "an" : "a";
      console.log(
        `${printable.name} is ${connector} ${String(value).toLowerCase()}`
      );
    } else {
      console.log(`${key} is ${value}`);
    }
  }
}

// Render enriched profile to an HTML page
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderPersonHTML(profile) {
  const name = escapeHtml(profile.name);
  const profession = escapeHtml(profile.profession);
  const image = escapeHtml(profile.image);
  const birthday = escapeHtml(profile.birthday);
  const birthSign = escapeHtml(profile.birth_sign);
  const birthplace = escapeHtml(profile.birthplace);
  const age = escapeHtml(profile.age);
  const socialLinks = Array.isArray(profile.social_links)
    ? profile.social_links
    : [];
  const content = Array.isArray(profile.content) ? profile.content : [];
  const fav = Array.isArray(profile.fans_also_viewed)
    ? profile.fans_also_viewed
    : [];
  const groups = Array.isArray(profile.is_a_member_of)
    ? profile.is_a_member_of
    : [];
  const sources = Array.isArray(profile.sources) ? profile.sources : [];

  // Build a clean meta line and escape; join with bullets
  const metaPieces = [];
  if (profession) metaPieces.push(profession);
  if (birthday) metaPieces.push(`Born: ${birthday}`);
  if (birthSign) metaPieces.push(`Sign: ${birthSign}`);
  if (birthplace) metaPieces.push(birthplace);
  if (age) metaPieces.push(age);
  const metaHtmlText = metaPieces.map(escapeHtml).join(' • ');

  const socialHtml = socialLinks
    .map(
      (url) =>
        `<li><a href="${escapeHtml(
          url
        )}" target="_blank" rel="noopener noreferrer">${escapeHtml(
          url
        )}</a></li>`
    )
    .join("");

  const contentHtml = content
    .map(
      (sec) => `
      <section class="content-section">
        <h2>${escapeHtml(sec.header)}</h2>
        <p>${escapeHtml(sec.content)}</p>
      </section>
    `
    )
    .join("");

  const favHtml = fav
    .map(
      (p) => `
      <div class="card">
        ${
          p.image
            ? `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}"/>`
            : ""
        }
        <div class="card-body">
          <a class="card-title" href="${escapeHtml(
            p.link || "#"
          )}" target="_blank" rel="noopener noreferrer">${escapeHtml(
        p.name || ""
      )}</a>
          <div class="card-sub">${escapeHtml(p.profession || "")}</div>
        </div>
      </div>
    `
    )
    .join("");

  const groupsHtml = groups
    .map(
      (g) => `
      <div class="chip">
        ${
          g.image
            ? `<img src="${escapeHtml(g.image)}" alt="${escapeHtml(g.title)}"/>`
            : ""
        }
        ${
          g.link
            ? `<a href="${escapeHtml(
                g.link
              )}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                g.title
              )}</a>`
            : `${escapeHtml(g.title)}`
        }
      </div>
    `
    )
    .join("");

  const sourcesHtml = sources
    .map(
      (s) =>
        `<li><a href="${escapeHtml(
          s.url || "#"
        )}" target="_blank" rel="noopener noreferrer">${escapeHtml(
          s.title || s.url || "Source"
        )}</a></li>`
    )
    .join("");

  const htmlDoc = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${name} - Profile</title>
    <style>
      :root { --fg:#1a1a1a; --muted:#666; --bg:#fafafa; --card:#fff; --accent:#2b6cb0; }
      body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin:0; color:var(--fg); background:var(--bg); }
      .container { max-width: 1000px; margin: 0 auto; padding: 24px; }
      header.profile { display:flex; gap:24px; align-items:flex-start; }
      header.profile img.hero { width:180px; height:180px; object-fit:cover; border-radius:12px; background:#ddd; }
      header.profile h1 { margin:0 0 8px; font-size: 28px; }
      header.profile .meta { color: var(--muted); margin: 4px 0; }
      ul.inline { list-style:none; padding:0; margin: 8px 0 0; display:flex; flex-wrap:wrap; gap:8px; }
      ul.inline li { margin:0; }
      ul.inline a { color: var(--accent); text-decoration:none; word-break: break-all; }
      section.content-section { background: var(--card); padding:16px; border-radius:10px; box-shadow: 0 1px 2px rgba(0,0,0,0.05); margin:16px 0; }
      section.content-section h2 { margin:0 0 8px; font-size:20px; }
      .grid { display:grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
      .card { background: var(--card); border-radius:10px; overflow:hidden; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
      .card img { width:100%; height:140px; object-fit:cover; display:block; }
      .card-body { padding:10px; }
      .card-title { display:block; color:var(--accent); font-weight:600; text-decoration:none; margin-bottom:4px; }
      .card-sub { color: var(--muted); font-size: 13px; }
      .chips { display:flex; flex-wrap:wrap; gap:8px; }
      .chip { background: var(--card); padding:8px 10px; border-radius:20px; display:flex; gap:8px; align-items:center; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
      .chip img { width:24px; height:24px; object-fit:cover; border-radius:50%; }
      footer { margin-top:24px; color: var(--muted); font-size: 13px; }
    </style>
  </head>
  <body>
    <div class="container">
      <header class="profile">
        ${image ? `<img class="hero" src="${image}" alt="${name}" />` : ""}
        <div>
          <h1>${name}</h1>
          <div class="meta">${profession}${
    birthday ? ` â€¢ Born: ${birthday}` : ""
  }${birthSign ? ` â€¢ Sign: ${birthSign}` : ""}${
    birthplace ? ` â€¢ ${birthplace}` : ""
  }${age ? ` â€¢ ${age}` : ""}</div>
          ${socialLinks.length ? `<ul class="inline">${socialHtml}</ul>` : ""}
        </div>
      </header>

      ${contentHtml}

      ${
        fav.length
          ? `<section class="content-section"><h2>Fans Also Viewed</h2><div class="grid">${favHtml}</div></section>`
          : ""
      }

      ${
        groups.length
          ? `<section class="content-section"><h2>Is a Member Of</h2><div class="chips">${groupsHtml}</div></section>`
          : ""
      }

      ${
        sources.length
          ? `<section class="content-section"><h2>Sources</h2><ul>${sourcesHtml}</ul></section>`
          : ""
      }

      <footer>Generated from enriched JSON</footer>
    </div>
  </body>
</html>`;
  // Replace the meta block with cleaned bullets and strip replacement chars
  return htmlDoc
    .replace(/<div class=\"meta\">[\s\S]*?<\/div>/, `<div class=\"meta\">${metaHtmlText}</div>`)
    .replace(/\uFFFD/g, '');
}

async function enrichProfile(existingData, opts = {}) {
  const requestedModel = opts?.model || RESPONSES_MODEL;
  const minSources = Number(opts?.minSources ?? MIN_SOURCES);
  const supportsWebSearch = (m) => /mini/i.test(String(m || ""));
  const model = supportsWebSearch(requestedModel) ? requestedModel : WEBSEARCH_MODEL;
  if (String(process.env.DEBUG)?.toLowerCase() === "true" && model !== requestedModel) {
    console.log(`Switching model ${requestedModel} -> ${model} for web_search support`);
  }
  const instructions = `
You are a meticulous OSINT-style researcher and editor that enriches person profiles.

TOOLS
- You may use the web_search tool. Prefer official sites, major outlets, verified social profiles, and well-known databases.
- Think through your search plan silently, then call tools. Do NOT reveal your reasoning.
- Do not fabricate URLs. If a fact cannot be confirmed, set it to EPRTY STRING.

OBJECTIVE
Given seed/base fields about a real person, you will:
1) Disambiguate the person (country, profession, era, notable works).
2) Search the public web for credible facts and links about THIS person only.
3) Extract and normalize facts to the provided JSON Schema.
4) Paraphrase in fresh wording (no copying from sources or user input; avoid >6 consecutive words from any source).
5) Merge: keep seed fields unless contradicted by multiple credible sources; if conflicts remain, keep the seed value and note the discrepancy in a "content" item with header "Notes".
6) ALWAYS include a "sources" array of the URLs used (deduplicated, up to 10, prefer primary/official). Include at least ${minSources} credible sources when possible.

CONTENT & STYLE RULES
- Third person, neutral tone. No hype or speculation.
- Respect privacy: no private addresses, emails, phone numbers, or unverified rumors.
- Preserve and repair diacritics (e.g., 'Ãcaro', 'Ãlvaro').
- â€œRepair mojibake (e.g., 'SAï¿½o' -> 'SÃ£o').â€
- Dates: keep as given by sources (e.g., "March 17, 1976"). If unknown, "" (empty string).
- If you cannot confidently match the person, return an object with only the known fields plus "content":[{"header":"Notes","content":"Ambiguity unresolved"}] and minimal "sources".
- Only include verified, canonical social links (https, no shorteners/aggregators).â€
- If birthday present, compute 'age' reliably; else leave empty.

Process:
1) Read the provided base profile (seed) and treat it as unverified hints.
2) Plan 7-10 targeted searches (person + profession + nationality + clubs/works; add aliases/diacritics).
3) Execute web searches; open and read top relevant results; cross-check conflicts. If fewer than ${minSources} credible sources are found, continue searching until at least ${minSources} are included (or no more credible sources can be found).
4) Fill the schema: keep seed values that are confirmed; correct or complete them when sources disagree; set "" when not verifiable.
5) Write a fresh, well-structured "bio" (or "About") paragraph that summarizes the most relevant career highlights and context without copying.
6) Return ONLY the final JSON object (no explanations), validated against the schema.


OUTPUT
- Return ONLY a single JSON object conforming to the provided JSON Schema (strict). No extra keys. No prose outside JSON.

`;

  const user = `Use the web_search tool to enrich this person profile. 
Base info (authoritative seed):
${JSON.stringify(existingData, null, 2)}

Your job:
- Confirm identity from the seed (profession, country, era, notable works).
- Search and extract additional facts and verified social/profile links.First detect the person's primary domain(s), then prioritize accordingly:
    - Actors/Filmmakers: official site, agency/studio bios, IMDb, TMDb, major trade press (Variety, The Hollywood Reporter).
    - Musicians: official site, label/management pages, Spotify/Apple Music artist pages, Discogs, Billboard.
    - Athletes: team/league/federation pages (e.g., FIFA, UEFA, NBA, IOC), Transfermarkt, ESPN, FBref.
    - Gamers/Streamers/Esports: verified Twitch/YouTube channels, Liquipedia, HLTV, team/org sites.
    - Influencers/Creators: verified Instagram/TikTok/X profiles, Linktree/Beacons, platform creator pages.
    - Authors/Academics/Journalists: publisher/imprint pages, university/staff bios, ORCID, Google Scholar, outlet mastheads.
    - Entrepreneurs/Business figures: company site/pressroom, Crunchbase, major business press.
    - General: official website, Wikipedia/encyclopedias, major reputable news outlets.
- Paraphrase the bio so it is not a copy of any source or the seed.
- Merge into the provided schema. Maintain seed values unless strong evidence (2+ credible sources) contradicts; if conflict persists, keep the seed value and describe the conflict in a "content" item with header "Notes".
- Populate every key; if unknown, set ""(empty string).
- Include "sources": an array of { "url": "...", "title": "..." } for the most relevant pages used (max 10). Include at least ${minSources} credible sources when feasible.

Return ONLY JSON that validates against this schema (strict):
${PERSON_PROFILE_SCHEMA}
`;

  const responses = await client.responses.create({
    model,
    tools: [{ type: "web_search" }],
    instructions,
    input: user,
    max_output_tokens: MAX_OUTPUT_TOKENS,
    text: {
      format: {
        type: "json_schema",
        name: "PersonProfile",
        schema: PERSON_PROFILE_SCHEMA,
        strict: true,
      },
    },
  });
  if (String(process.env.DEBUG)?.toLowerCase() === "true") {
    try {
      console.log("usage:", responses?.usage);
    } catch {}
  }
  const text =
    responses.output_text ?? JSON.stringify(responses.output_parsed ?? {});
  return JSON.parse(text);
}
async function enrichProfileWithRetry(existingData) {
  const attempt1 = await enrichProfile(existingData, {
    model: RESPONSES_MODEL,
    minSources: MIN_SOURCES,
  });
  const sources1 = Array.isArray(attempt1?.sources) ? attempt1.sources.length : 0;
  if (String(process.env.DEBUG)?.toLowerCase() === "true") {
    console.log(`enrich attempt1 model=${RESPONSES_MODEL} sources=${sources1}`);
  }
  if (sources1 >= MIN_SOURCES) return attempt1;

  const attempt2 = await enrichProfile(existingData, {
    model: FALLBACK_MODEL,
    minSources: Math.max(MIN_SOURCES, 6),
  });
  const sources2 = Array.isArray(attempt2?.sources) ? attempt2.sources.length : 0;
  if (String(process.env.DEBUG)?.toLowerCase() === "true") {
    console.log(`enrich attempt2 model=${FALLBACK_MODEL} sources=${sources2}`);
  }
  return attempt2;
}
// Unified extract + enrich + write JSON and HTML
(async () => {
  try {
    const arg1 = process.argv[2];
    const n = Math.max(1, Math.floor(Number(arg1) || 1));
    const files = await getNFilesInFolder("people", n);

    const outDir = join(__dirname, "enriched");
    const outHtmlDir = join(__dirname, "enriched_html");
    await mkdir(outDir, { recursive: true });
    await mkdir(outHtmlDir, { recursive: true });

    const htmlPaths = [];
    for (let i = 0; i < files.length; i++) {
      const { absolutePath, fileName } = files[i];

      // Extract summary and print
      const summary = await extractPersonFields(absolutePath);
      //printKeyIsValue(summary);
      if (i < files.length - 1) console.log("");

      // Enrich (with fallback if too few sources)
      const enriched = await enrichProfileWithRetry(summary);
      const validation = validatePersonProfile(enriched);
      if (!validation.valid) {
        console.error(`Validation failed for ${fileName}`);
        console.error(validation.errors);
        continue;
      }

      // Write JSON
      const outPath = join(outDir, fileName);
      await writeFile(outPath, JSON.stringify(enriched, null, 2), "utf8");
      console.log(`Enriched -> ${outPath}`);

      // Write HTML
      const base = fileName.replace(/\.json$/i, "");
      const htmlPath = join(outHtmlDir, `${base}.html`);
      const html = renderPersonHTML(enriched);
      await writeFile(htmlPath, html, "utf8");
      console.log(`HTML -> ${htmlPath}`);
      htmlPaths.push({ name: enriched.name || base, file: `${base}.html` });
    }

    if (htmlPaths.length) {
      const links = htmlPaths
        .map(
          (h) =>
            `<li><a href="./${escapeHtml(h.file)}">${escapeHtml(
              h.name
            )}</a></li>`
        )
        .join("");
      const indexHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>Enriched Profiles</title></head><body><h1>Enriched Profiles</h1><ul>${links}</ul></body></html>`;
      await writeFile(join(outHtmlDir, "index.html"), indexHtml, "utf8");
    }
  } catch (err) {
    console.error(err?.message || err);
    process.exitCode = 1;
  }
})();
