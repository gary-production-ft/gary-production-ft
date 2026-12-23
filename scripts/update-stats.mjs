import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const USERNAME = process.env.GITHUB_REPOSITORY_OWNER || 'gary-production-ft';
const REPO_ROOT = process.argv[2] || process.cwd();
const ASSETS_DIR = path.join(REPO_ROOT, 'assets');

const query = `
query($login: String!) {
  user(login: $login) {
    name
    login
    followers { totalCount }
    publicRepos: repositories(privacy: PUBLIC, ownerAffiliations: OWNER, isFork: false) {
      totalCount
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
      totalCount
      nodes {
        name
        isPrivate
        stargazerCount
        forkCount
        languages(first: 10, orderBy: {field: SIZE, direction: DESC}) {
          edges { size node { name color } }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays { contributionCount date }
        }
      }
    }
  }
}
`;

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fetchStats() {
  let raw;
  if (process.env.GITHUB_TOKEN) {
    // Supported inside GitHub Actions via fetch
    throw new Error('USE_FETCH');
  }
  raw = execFileSync('gh', ['api', 'graphql', '-F', `login=${USERNAME}`, '-f', `query=${query}`], {
    encoding: 'utf8',
  });
  return JSON.parse(raw).data.user;
}

async function fetchStatsAsync() {
  if (!process.env.GITHUB_TOKEN) {
    return fetchStats();
  }
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'Content-Type': 'application/json',
      'User-Agent': 'gary-production-ft-profile-updater',
    },
    body: JSON.stringify({ query, variables: { login: USERNAME } }),
  });
  if (!res.ok) {
    throw new Error(`GraphQL HTTP ${res.status}: ${await res.text()}`);
  }
  const json = await res.json();
  if (json.errors) {
    throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data.user;
}

function renderGithubStatsSvg(metrics) {
  const {
    totalContributions,
    commits,
    publicRepos,
    totalRepos,
    stars,
    activeDays,
    longestStreak,
    currentStreak,
    followers,
  } = metrics;

  // Compute radial ring arc for commits share / consistency visual (0..100%)
  const r = 46;
  const circ = 2 * Math.PI * r; // ~289.03
  const pct = Math.min(1, Math.max(0.18, commits / Math.max(totalContributions, 1)));
  const dash = (circ * pct).toFixed(1);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 580 230" width="580" height="230" role="img" aria-label="Om Pawar GitHub Telemetry">
  <defs>
    <linearGradient id="cardBg1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#070B16"/>
      <stop offset="100%" stop-color="#0E162B"/>
    </linearGradient>
    <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#7C5CFC"/>
      <stop offset="55%" stop-color="#22D3EE"/>
      <stop offset="100%" stop-color="#34D399"/>
    </linearGradient>
  </defs>

  <rect width="580" height="230" rx="16" fill="url(#cardBg1)" stroke="#1E293B" stroke-width="1.5"/>

  <!-- Header -->
  <circle cx="26" cy="28" r="4.5" fill="#34D399">
    <animate attributeName="opacity" values="1;0.3;1" dur="2s" repeatCount="indefinite"/>
  </circle>
  <text x="40" y="32" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="11.5" font-weight="700" letter-spacing="1.2" fill="#22D3EE">
    GITHUB TELEMETRY · @${esc(USERNAME.toUpperCase())}
  </text>

  <!-- 2x2 Stat Tiles -->
  <g transform="translate(22, 54)" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif">
    <rect x="0" y="0" width="176" height="72" rx="10" fill="#0F172A" stroke="#7C5CFC" stroke-opacity="0.45"/>
    <text x="14" y="22" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700" fill="#A78BFA">CONTRIBUTIONS (12M)</text>
    <text x="14" y="54" font-size="26" font-weight="800" fill="#F8FAFC">${totalContributions}</text>

    <rect x="190" y="0" width="176" height="72" rx="10" fill="#0F172A" stroke="#22D3EE" stroke-opacity="0.45"/>
    <text x="204" y="22" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700" fill="#67E8F9">COMMITS (12M)</text>
    <text x="204" y="54" font-size="26" font-weight="800" fill="#F8FAFC">${commits}</text>

    <rect x="0" y="84" width="176" height="72" rx="10" fill="#0F172A" stroke="#34D399" stroke-opacity="0.45"/>
    <text x="14" y="106" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700" fill="#6EE7B7">REPOSITORIES</text>
    <text x="14" y="138" font-size="24" font-weight="800" fill="#F8FAFC">${publicRepos} <tspan font-size="12" font-weight="600" fill="#94A3B8">public · ${totalRepos} total</tspan></text>

    <rect x="190" y="84" width="176" height="72" rx="10" fill="#0F172A" stroke="#FBBF24" stroke-opacity="0.45"/>
    <text x="204" y="106" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700" fill="#FDE68A">STREAK · ACTIVE DAYS</text>
    <text x="204" y="138" font-size="24" font-weight="800" fill="#F8FAFC">${currentStreak}d <tspan font-size="12" font-weight="600" fill="#94A3B8">(${activeDays}d active)</tspan></text>
  </g>

  <!-- Right Gauge -->
  <g transform="translate(480, 122)">
    <circle cx="0" cy="0" r="${r}" fill="none" stroke="#1E293B" stroke-width="9"/>
    <circle cx="0" cy="0" r="${r}" fill="none" stroke="url(#ringGrad)" stroke-width="9" stroke-linecap="round"
            stroke-dasharray="${dash} ${circ.toFixed(1)}" transform="rotate(-90)">
      <animate attributeName="stroke-opacity" values="0.85;1;0.85" dur="3s" repeatCount="indefinite"/>
    </circle>
    <text x="0" y="4" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="22" font-weight="800" fill="#F8FAFC">
      ${Math.round(pct * 100)}%
    </text>
    <text x="0" y="21" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9.5" fill="#94A3B8">
      COMMIT SHARE
    </text>
    <text x="0" y="78" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10" fill="#94A3B8">
      Best: ${longestStreak}d · Stars: ${stars} · Followers: ${followers}
    </text>
  </g>
</svg>
`;
}

function renderTopLanguagesSvg(topLangs) {
  const paletteFallback = ['#7C5CFC', '#22D3EE', '#34D399', '#FBBF24', '#F472B6', '#60A5FA'];
  const items = topLangs.slice(0, 6);
  const barWidth = 536;

  // Build stacked top bar segments
  let xOffset = 0;
  const segments = items
    .map((l, i) => {
      const w = Math.max(4, (l.pctNum / 100) * barWidth);
      const color = l.color || paletteFallback[i % paletteFallback.length];
      const seg = `<rect x="${xOffset.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="12" fill="${esc(color)}"/>`;
      xOffset += w;
      return seg;
    })
    .join('\n      ');

  // 2 columns x 3 rows for clean layout
  const rows = items
    .map((l, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const gx = col * 274;
      const gy = row * 40;
      const color = l.color || paletteFallback[i % paletteFallback.length];
      const fillW = Math.max(6, Math.round((l.pctNum / 100) * 246));
      return `<g transform="translate(${gx}, ${gy})">
      <circle cx="6" cy="7" r="4.5" fill="${esc(color)}"/>
      <text x="18" y="11" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="12.5" font-weight="600" fill="#F8FAFC">${esc(l.name)}</text>
      <text x="246" y="11" text-anchor="end" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#CBD5E1">${l.pct}%</text>
      <rect x="0" y="19" width="246" height="6" rx="3" fill="#1E293B"/>
      <rect x="0" y="19" width="${fillW}" height="6" rx="3" fill="${esc(color)}">
        <animate attributeName="opacity" values="0.82;1;0.82" dur="${2.4 + i * 0.3}s" repeatCount="indefinite"/>
      </rect>
    </g>`;
    })
    .join('\n    ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 580 230" width="580" height="230" role="img" aria-label="Most Used Languages across Repositories">
  <defs>
    <linearGradient id="cardBg2" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#070B16"/>
      <stop offset="100%" stop-color="#0E162B"/>
    </linearGradient>
    <clipPath id="barClip">
      <rect x="0" y="0" width="${barWidth}" height="12" rx="6"/>
    </clipPath>
  </defs>

  <rect width="580" height="230" rx="16" fill="url(#cardBg2)" stroke="#1E293B" stroke-width="1.5"/>

  <circle cx="26" cy="28" r="4.5" fill="#7C5CFC">
    <animate attributeName="opacity" values="0.4;1;0.4" dur="2.2s" repeatCount="indefinite"/>
  </circle>
  <text x="40" y="32" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="11.5" font-weight="700" letter-spacing="1.2" fill="#22D3EE">
    TOP LANGUAGES · REPOSITORY BYTE BREAKDOWN
  </text>

  <!-- Stacked Spectrum Bar -->
  <g transform="translate(22, 54)" clip-path="url(#barClip)">
    <rect x="0" y="0" width="${barWidth}" height="12" fill="#1E293B"/>
    ${segments}
  </g>

  <!-- Language Rows -->
  <g transform="translate(22, 90)">
    ${rows}
  </g>
</svg>
`;
}

function renderActivityGraphSvg(weeklyTotals, totalContributions) {
  const count = weeklyTotals.length;
  const maxVal = Math.max(10, ...weeklyTotals);
  const padL = 56;
  const padR = 28;
  const padT = 62;
  const padB = 40;
  const chartW = 1200 - padL - padR;
  const chartH = 260 - padT - padB;

  const pts = weeklyTotals.map((val, i) => {
    const x = padL + (i / Math.max(1, count - 1)) * chartW;
    const y = padT + chartH - (val / maxVal) * chartH;
    return { x, y, val };
  });

  // Smooth monotone-ish path
  let linePath = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const cx = ((prev.x + cur.x) / 2).toFixed(1);
    linePath += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${cur.y.toFixed(1)}, ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
  }
  const bottomY = (padT + chartH).toFixed(1);
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${bottomY} L ${pts[0].x.toFixed(1)} ${bottomY} Z`;

  const gridLines = [0, 0.5, 1]
    .map((frac) => {
      const y = (padT + chartH * (1 - frac)).toFixed(1);
      const label = Math.round(maxVal * frac);
      return `<line x1="${padL}" y1="${y}" x2="${1200 - padR}" y2="${y}" stroke="#1E293B" stroke-dasharray="4 4"/>
  <text x="${padL - 10}" y="${Number(y) + 4}" text-anchor="end" font-family="ui-monospace, monospace" font-size="10.5" fill="#64748B">${label}</text>`;
    })
    .join('\n  ');

  const dots = pts
    .filter((p) => p.val > 0)
    .map(
      (p) =>
        `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#070B16" stroke="#34D399" stroke-width="2.2"/>`
    )
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 260" width="1200" height="260" role="img" aria-label="26-Week Contribution Activity Wave">
  <defs>
    <linearGradient id="waveBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#070B16"/>
      <stop offset="100%" stop-color="#0C1427"/>
    </linearGradient>
    <linearGradient id="lineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#7C5CFC"/>
      <stop offset="50%" stop-color="#22D3EE"/>
      <stop offset="100%" stop-color="#34D399"/>
    </linearGradient>
    <linearGradient id="areaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#22D3EE" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#7C5CFC" stop-opacity="0.02"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="260" rx="16" fill="url(#waveBg)" stroke="#1E293B" stroke-width="1.5"/>

  <circle cx="28" cy="28" r="4.5" fill="#22D3EE">
    <animate attributeName="opacity" values="1;0.3;1" dur="2s" repeatCount="indefinite"/>
  </circle>
  <text x="42" y="32" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" font-weight="700" letter-spacing="1.2" fill="#22D3EE">
    CONTRIBUTION ACTIVITY · LAST 26 WEEKS
  </text>
  <text x="1172" y="32" text-anchor="end" font-family="ui-monospace, monospace" font-size="11.5" font-weight="600" fill="#94A3B8">
    Peak: ${maxVal}/wk · 12m Total: ${totalContributions}
  </text>

  ${gridLines}
  <path d="${areaPath}" fill="url(#areaGrad)"/>
  <path d="${linePath}" fill="none" stroke="url(#lineGrad)" stroke-width="3" stroke-linecap="round"/>
  ${dots}

  <text x="${padL}" y="244" font-family="ui-monospace, monospace" font-size="10.5" fill="#64748B">26 weeks ago</text>
  <text x="${1200 - padR}" y="244" text-anchor="end" font-family="ui-monospace, monospace" font-size="10.5" fill="#34D399">This week</text>
</svg>
`;
}

async function main() {
  const user = await fetchStatsAsync();
  const repos = user.repositories.nodes;

  const langMap = new Map();
  let stars = 0;
  for (const r of repos) {
    stars += r.stargazerCount;
    for (const e of r.languages.edges) {
      const prev = langMap.get(e.node.name) || { size: 0, color: e.node.color };
      prev.size += e.size;
      langMap.set(e.node.name, prev);
    }
  }
  const totalBytes = Math.max(1, [...langMap.values()].reduce((s, v) => s + v.size, 0));
  const topLangs = [...langMap.entries()]
    .sort((a, b) => b[1].size - a[1].size)
    .map(([name, v]) => {
      const pctNum = (v.size / totalBytes) * 100;
      return { name, pctNum, pct: pctNum.toFixed(1), color: v.color };
    });

  const days = user.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
  let longestStreak = 0;
  let cur = 0;
  let activeDays = 0;
  for (const d of days) {
    if (d.contributionCount > 0) {
      cur++;
      activeDays++;
      if (cur > longestStreak) longestStreak = cur;
    } else {
      cur = 0;
    }
  }
  let currentStreak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount > 0) currentStreak++;
    else if (i === days.length - 1) continue;
    else break;
  }

  const weeklyTotals = user.contributionsCollection.contributionCalendar.weeks
    .slice(-26)
    .map((w) => w.contributionDays.reduce((s, d) => s + d.contributionCount, 0));

  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(ASSETS_DIR, 'github-stats.svg'),
    renderGithubStatsSvg({
      totalContributions: user.contributionsCollection.contributionCalendar.totalContributions,
      commits: user.contributionsCollection.totalCommitContributions,
      publicRepos: user.publicRepos.totalCount,
      totalRepos: user.repositories.totalCount,
      stars,
      activeDays,
      longestStreak,
      currentStreak,
      followers: user.followers.totalCount,
    })
  );
  fs.writeFileSync(path.join(ASSETS_DIR, 'top-languages.svg'), renderTopLanguagesSvg(topLangs));
  fs.writeFileSync(
    path.join(ASSETS_DIR, 'activity-graph.svg'),
    renderActivityGraphSvg(weeklyTotals, user.contributionsCollection.contributionCalendar.totalContributions)
  );
  console.log('Generated telemetry SVGs into', ASSETS_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
