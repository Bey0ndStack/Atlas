"use client";

import { BookOpen, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { Finding } from "@atlas/domain";
// Deep import: the @atlas/domain barrel is a single CommonJS bundle (zod, XML parser, catalog, rules).
import { findingKnowledgeQuery } from "@atlas/domain-dist/knowledge/knowledge";
import { call } from "../architecture/api";

type KnowledgeHit = {
  chunkId: string;
  score: number;
  heading: string;
  excerpt: string;
  flags: string[];
  source: { name: string; publisher: string; citationUrl: string | null; scope: string };
};

/** RAG-backed documentation for a finding. Supporting knowledge only; it never changes the finding. */
export function RelatedDocs({
  org,
  finding,
  rule,
  kindOf,
}: {
  org: string;
  finding: Finding;
  rule: Parameters<typeof findingKnowledgeQuery>[1];
  kindOf?: (resourceId: string) => string | undefined;
}) {
  const query = findingKnowledgeQuery(finding, rule, (id) => kindOf?.(id));
  const [hits, setHits] = useState<KnowledgeHit[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    call<{ hits: KnowledgeHit[] }>(
      `/api/v1/orgs/${encodeURIComponent(org)}/knowledge/search?q=${encodeURIComponent(query)}&limit=3`,
    )
      .then((r) => alive && setHits(r.hits))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [org, query]);
  return (
    <div className="border-line rounded border p-2.5" aria-label="Related documentation">
      <p className="text-fg-muted mb-1.5 flex flex-wrap items-center gap-x-1.5 text-xs font-medium">
        <BookOpen size={13} aria-hidden /> Related documentation
        <span className="font-normal max-sm:basis-full">
          · from the knowledge base; supporting information, not part of the rule result
        </span>
      </p>
      {error ? (
        <p className="text-fg-muted text-xs">The knowledge base is unavailable.</p>
      ) : hits === null ? (
        <p className="text-fg-muted flex items-center gap-1.5 text-xs">
          <LoaderCircle size={12} className="animate-spin" aria-hidden /> Searching…
        </p>
      ) : hits.length ? (
        <ul className="space-y-1.5">
          {hits.map((h) => (
            <li key={h.chunkId} className="text-xs">
              {h.source.citationUrl ? (
                <a
                  href={h.source.citationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-fg underline-offset-4 hover:underline"
                >
                  {h.heading}
                </a>
              ) : (
                <span className="text-fg">{h.heading}</span>
              )}
              <span className="text-fg-muted"> · {h.source.publisher}</span>
              <p className="text-fg-2 mt-0.5 line-clamp-2">{h.excerpt}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-fg-muted text-xs">No indexed documentation matches yet.</p>
      )}
    </div>
  );
}
