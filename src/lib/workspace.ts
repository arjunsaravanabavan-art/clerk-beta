import { BlogPost, SeoAudit, TrafficCluster } from '../types';
import {
  connectGoogleWorkspace,
  FIREBASE_PROJECT_ID,
  getWorkspaceAccessToken,
} from './firebase';
import { downloadTextFile } from './seoUtils';

async function requireWorkspaceToken(): Promise<string> {
  let token = getWorkspaceAccessToken();
  if (!token) {
    const res = await connectGoogleWorkspace();
    token = res.accessToken;
  }
  if (!token) {
    throw new Error(
      `Google Docs/Sheets access was not granted. Add your email under Test Users in Google Cloud Console (project ${FIREBASE_PROJECT_ID}) or use instant .doc / .csv export.`
    );
  }
  return token;
}

// Instant offline-capable Docs-compatible .doc export (opens natively in Google Docs & Word)
export function downloadBlogPostAsDoc(post: BlogPost, brandName: string) {
  const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>${post.title}</title></head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #111;">
  <h1>${post.title}</h1>
  <p><strong>Brand:</strong> ${brandName} | <strong>Keyword:</strong> ${post.primaryKeyword} | <strong>Slug:</strong> /blog/${post.slug}</p>
  <p><strong>Meta Title:</strong> ${post.metaTitle}<br/><strong>Meta Description:</strong> ${post.metaDescription}</p>
  <hr/>
  <pre style="white-space: pre-wrap; font-family: Arial, sans-serif;">${post.contentMarkdown}</pre>
  ${
    post.faqs.length > 0
      ? `<h2>Frequently Asked Questions</h2>${post.faqs
          .map((f) => `<p><strong>Q: ${f.question}</strong><br/>${f.answer}</p>`)
          .join('')}`
      : ''
  }
</body>
</html>`;
  downloadTextFile(`${post.slug || 'seo-post'}.doc`, html, 'application/msword');
}

function csvCell(val: string): string {
  const escaped = (val || '').replace(/"/g, '""');
  return `"${escaped}"`;
}

// Instant Sheets-compatible CSV export for SEO Audits
export function downloadAuditAsCsv(audit: SeoAudit) {
  const header = ['Severity', 'Category', 'Finding', 'Impact', 'Recommended Fix'];
  const rows = [
    header.map(csvCell).join(','),
    ...audit.issues.map((i) =>
      [i.severity, i.category, i.title, i.impact, i.fix].map(csvCell).join(',')
    ),
  ];
  downloadTextFile(`seo-audit-${Date.now().toString(36)}.csv`, rows.join('\n'), 'text/csv');
}

// Instant Sheets-compatible CSV export for Keyword Clusters
export function downloadClustersAsCsv(clusters: TrafficCluster[]) {
  const header = [
    'Pillar Topic',
    'Crowd Potential',
    'Search Intent',
    'Long-Tail Keyword',
    'Difficulty',
    'Crowd Click Hook',
    'Trending Angle',
  ];
  const rows: string[] = [header.map(csvCell).join(',')];
  for (const c of clusters) {
    for (const kw of c.keywords) {
      rows.push(
        [
          c.pillarTopic,
          c.crowdPotential,
          kw.intent || c.searchIntent,
          kw.term,
          kw.difficulty,
          kw.crowdHook,
          c.trendingAngle,
        ]
          .map(csvCell)
          .join(',')
      );
    }
  }
  downloadTextFile(`keyword-plan-${Date.now().toString(36)}.csv`, rows.join('\n'), 'text/csv');
}

export async function exportBlogPostToGoogleDocs(
  post: BlogPost,
  brandName: string
): Promise<{ documentId: string; url: string }> {
  const accessToken = await requireWorkspaceToken();

  const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: `${post.title} — ${brandName || 'RankPress SEO Draft'}`,
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Google Docs create failed (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as { documentId: string };
  const documentId = created.documentId;

  const sections: string[] = [
    `${post.title}\n`,
    `Primary Keyword: ${post.primaryKeyword || 'N/A'} | Category: ${post.category || 'Editorial'} | Status: ${post.status}\n`,
    `SEO Meta Title: ${post.metaTitle}\n`,
    `SEO Meta Description: ${post.metaDescription}\n`,
    `Slug: /blog/${post.slug}\n\n`,
  ];

  if (post.keyTakeaways.length > 0) {
    sections.push('KEY TAKEAWAYS\n');
    for (const item of post.keyTakeaways) {
      sections.push(`• ${item}\n`);
    }
    sections.push('\n');
  }

  sections.push('ARTICLE CONTENT\n');
  sections.push(`${post.contentMarkdown}\n\n`);

  if (post.faqs.length > 0) {
    sections.push('FREQUENTLY ASKED QUESTIONS (FAQPage Schema)\n');
    for (const faq of post.faqs) {
      sections.push(`Q: ${faq.question}\nA: ${faq.answer}\n\n`);
    }
  }

  if (post.crowdKit?.linkedin || post.crowdKit?.twitterThread) {
    sections.push('CROWD DISTRIBUTION KIT\n');
    if (post.crowdKit.linkedin) {
      sections.push(`--- LinkedIn ---\n${post.crowdKit.linkedin}\n\n`);
    }
    if (post.crowdKit.twitterThread) {
      sections.push(`--- X / Twitter Thread ---\n${post.crowdKit.twitterThread}\n\n`);
    }
    if (post.crowdKit.newsletterBlurb) {
      sections.push(`--- Newsletter Teaser ---\n${post.crowdKit.newsletterBlurb}\n\n`);
    }
  }

  const updateRes = await fetch(
    `https://docs.googleapis.com/v1/documents/${documentId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: sections.join(''),
            },
          },
        ],
      }),
    }
  );

  if (!updateRes.ok) {
    const errText = await updateRes.text();
    throw new Error(`Google Docs write failed (${updateRes.status}): ${errText}`);
  }

  return {
    documentId,
    url: `https://docs.google.com/document/d/${documentId}/edit`,
  };
}

export async function exportSeoAuditToGoogleSheets(
  audit: SeoAudit
): Promise<{ spreadsheetId: string; url: string }> {
  const accessToken = await requireWorkspaceToken();

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: `RankPress SEO Audit — ${audit.targetUrl}`,
      },
      sheets: [
        { properties: { title: 'Audit Findings' } },
        { properties: { title: 'Score Summary' } },
      ],
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Google Sheets create failed (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const spreadsheetId = created.spreadsheetId;
  const findingsTab = created.sheets?.[0]?.properties?.title || 'Audit Findings';
  const summaryTab = created.sheets?.[1]?.properties?.title || 'Score Summary';

  const findingsRows = [
    ['Severity', 'Category', 'Finding', 'Impact', 'Recommended Fix'],
    ...audit.issues.map((issue) => [
      issue.severity,
      issue.category,
      issue.title,
      issue.impact,
      issue.fix,
    ]),
  ];

  const summaryRows = [
    ['Metric', 'Score / Value'],
    ['Target URL', audit.targetUrl],
    ['Overall SEO Score', String(audit.scores.overall)],
    ['Technical SEO', String(audit.scores.technical)],
    ['On-Page CTR', String(audit.scores.onPage)],
    ['Content Depth', String(audit.scores.content)],
    ['Indexing Readiness', String(audit.scores.indexing)],
    ['Executive Summary', audit.summary],
  ];

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: `'${findingsTab}'!A1`, values: findingsRows },
          { range: `'${summaryTab}'!A1`, values: summaryRows },
        ],
      }),
    }
  );

  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`Google Sheets write failed (${batchRes.status}): ${errText}`);
  }

  return {
    spreadsheetId,
    url: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

export async function exportTrafficClustersToGoogleSheets(
  clusters: TrafficCluster[],
  brandName: string
): Promise<{ spreadsheetId: string; url: string }> {
  const accessToken = await requireWorkspaceToken();

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: `RankPress Crowd Keyword Plan — ${brandName || 'Website'}`,
      },
      sheets: [{ properties: { title: 'Keyword Opportunities' } }],
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Google Sheets create failed (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const spreadsheetId = created.spreadsheetId;
  const tabName = created.sheets?.[0]?.properties?.title || 'Keyword Opportunities';

  const rows: string[][] = [
    [
      'Pillar Topic',
      'Crowd Potential',
      'Search Intent',
      'Long-Tail Keyword',
      'Difficulty',
      'Click / Crowd Hook',
      'Trending Angle',
    ],
  ];

  for (const cluster of clusters) {
    for (const kw of cluster.keywords) {
      rows.push([
        cluster.pillarTopic,
        cluster.crowdPotential,
        kw.intent || cluster.searchIntent,
        kw.term,
        kw.difficulty,
        kw.crowdHook,
        cluster.trendingAngle,
      ]);
    }
  }

  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`'${tabName}'!A1`)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );

  if (!writeRes.ok) {
    const errText = await writeRes.text();
    throw new Error(`Google Sheets write failed (${writeRes.status}): ${errText}`);
  }

  return {
    spreadsheetId,
    url: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}
