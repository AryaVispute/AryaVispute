// Builds the README's two stats cards (light + dark) from the GitHub API:
//   assets/stats-{light,dark}.svg  and  assets/langs-{light,dark}.svg
// Runs daily in .github/workflows/stats.yml; also works locally with `node scripts/build-stats.mjs`
// (set GITHUB_TOKEN for a higher rate limit). If any request fails, nothing is written,
// so the README never shows a broken or half-empty card.
import { readFileSync, writeFileSync } from "node:fs";

const USER = "AryaVispute";
// Notebook files store their outputs, so their byte counts drown out real code.
const EXCLUDED_LANGUAGES = new Set(["Jupyter Notebook"]);
const TOP_LANGUAGES = 5;

const root = new URL("..", import.meta.url);
const titles = JSON.parse(readFileSync(new URL("scripts/card-titles.json", root), "utf8"));

const headers = { Accept: "application/vnd.github+json", "User-Agent": `${USER}-profile-stats` };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function api(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json();
}

// ---- data -------------------------------------------------------------------
const user = await api(`/users/${USER}`);
const repos = (await api(`/users/${USER}/repos?per_page=100&type=owner`)).filter((r) => !r.fork);
const commits = (await api(`/search/commits?q=author:${USER}&per_page=1`)).total_count;

const bytes = {};
for (const repo of repos) {
  const langs = await api(`/repos/${USER}/${repo.name}/languages`);
  for (const [lang, n] of Object.entries(langs)) {
    if (!EXCLUDED_LANGUAGES.has(lang)) bytes[lang] = (bytes[lang] ?? 0) + n;
  }
}
const total = Object.values(bytes).reduce((a, b) => a + b, 0);
const languages = Object.entries(bytes)
  .sort((a, b) => b[1] - a[1])
  .slice(0, TOP_LANGUAGES)
  .map(([name, n]) => ({ name, pct: (n / total) * 100 }));

const stats = [
  { icon: "repo", label: "Public repos", value: user.public_repos },
  { icon: "commit", label: "Commits (public repos)", value: commits },
  { icon: "code", label: "Languages used", value: Object.keys(bytes).length },
  { icon: "calendar", label: "On GitHub since", value: new Date(user.created_at).getUTCFullYear() },
];

// ---- drawing ----------------------------------------------------------------
const themes = {
  light: { bg: "#fffbf2", ink: "#1f2a44", soft: "#5b6375", accent: "#b5442c", track: "#ede4cf", shades: ["#b5442c", "#1f2a44", "#5b6375", "#9aa1b2", "#c9ccd5"] },
  dark: { bg: "#1f2a44", ink: "#fffbf2", soft: "#c9ccd5", accent: "#ffe27a", track: "#36405c", shades: ["#ffe27a", "#fffbf2", "#c9ccd5", "#8f97ab", "#5b6375"] },
};
const W = 400;
const H = 175;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const icons = {
  repo: '<path d="M3 2.5h7.5a1.5 1.5 0 0 1 1.5 1.5v9H4.5A1.5 1.5 0 0 1 3 11.5z M3 11.5a1.5 1.5 0 0 1 1.5-1.5H12"/>',
  commit: '<circle cx="7.5" cy="7.5" r="2.6"/><path d="M1 7.5h3.9M10.1 7.5H14"/>',
  code: '<path d="M5 4 1.8 7.5 5 11M10 4l3.2 3.5L10 11"/>',
  calendar: '<rect x="2" y="3" width="11" height="10" rx="1.5"/><path d="M2 6.2h11M5 1.6v2.6M10 1.6v2.6"/>',
};

function frame(t, title, body, label) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t">
<title id="t">${esc(label)}</title>
<rect width="${W}" height="${H}" rx="10" fill="${t.bg}"/>
<line x1="14" y1="0" x2="14" y2="${H}" stroke="#ec7882" stroke-opacity="0.45" stroke-width="1.5"/>
<path transform="translate(28 40)" fill="${t.ink}" d="${titles[title].d}"/>
${body}
</svg>
`;
}

function statsCard(t) {
  const rows = stats
    .map((s, i) => {
      const y = 74 + i * 25;
      return `<g transform="translate(28 ${y - 11})" fill="none" stroke="${t.accent}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${icons[s.icon]}</g>
<text x="52" y="${y}" font-family="${FONT}" font-size="14" fill="${t.soft}">${esc(s.label)}</text>
<text x="${W - 28}" y="${y}" font-family="${FONT}" font-size="14" font-weight="600" fill="${t.ink}" text-anchor="end">${esc(s.value)}</text>`;
    })
    .join("\n");
  const label = `GitHub stats: ${stats.map((s) => `${s.label} ${s.value}`).join(", ")}`;
  return frame(t, "GitHub stats", rows, label);
}

function langsCard(t) {
  const barX = 28;
  const barW = W - 56;
  let x = barX;
  const segments = languages
    .map((l, i) => {
      const w = (l.pct / 100) * barW;
      const seg = `<rect x="${x.toFixed(1)}" y="58" width="${w.toFixed(1)}" height="10" fill="${t.shades[i]}"/>`;
      x += w;
      return seg;
    })
    .join("");
  const legend = languages
    .map((l, i) => {
      const col = i < 3 ? 0 : 1;
      const row = i < 3 ? i : i - 3;
      const lx = 28 + col * 182;
      const ly = 98 + row * 24;
      return `<circle cx="${lx + 5}" cy="${ly - 5}" r="5" fill="${t.shades[i]}"/>
<text x="${lx + 18}" y="${ly}" font-family="${FONT}" font-size="14" fill="${t.ink}">${esc(l.name)} <tspan fill="${t.soft}">${l.pct.toFixed(1)}%</tspan></text>`;
    })
    .join("\n");
  const body = `<clipPath id="bar"><rect x="${barX}" y="58" width="${barW}" height="10" rx="5"/></clipPath>
<rect x="${barX}" y="58" width="${barW}" height="10" rx="5" fill="${t.track}"/>
<g clip-path="url(#bar)">${segments}</g>
${legend}`;
  const label = `Top languages: ${languages.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(", ")}`;
  return frame(t, "Top languages", body, label);
}

for (const [name, t] of Object.entries(themes)) {
  writeFileSync(new URL(`assets/stats-${name}.svg`, root), statsCard(t));
  writeFileSync(new URL(`assets/langs-${name}.svg`, root), langsCard(t));
}
console.log({ stats: stats.map((s) => `${s.label}: ${s.value}`), languages: languages.map((l) => `${l.name} ${l.pct.toFixed(1)}%`) });
