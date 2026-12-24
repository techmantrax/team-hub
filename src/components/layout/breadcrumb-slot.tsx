import { Suspense } from "react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { resolveBreadcrumbs } from "@/lib/breadcrumbs";
import { requireUser } from "@/server/auth/current-user";
import { getDocument } from "@/server/docs/documents.service";
import { getIssueDetail } from "@/server/issues/issues.service";
import { getProjectBySlug } from "@/server/projects/projects.service";
import { getPage } from "@/server/wiki/wiki.service";

type Segments = Promise<string[]>;

/**
 * Breadcrumbs for a workspace URL, with real names. Used by the @breadcrumbs slot
 * pages. The boundary lives in the slot's own segment, so client navigations show
 * the page while the names load.
 */
export function BreadcrumbSlot({ segments }: { segments: Segments }) {
  return (
    <Suspense fallback={null}>
      <ResolvedBreadcrumbs segments={segments} />
    </Suspense>
  );
}

/** Lookups go through the same services (and access checks) as the pages. */
async function ResolvedBreadcrumbs({ segments: segmentsPromise }: { segments: Segments }) {
  const segments = await segmentsPromise;
  const actor = await requireUser();
  const crumbs = await resolveBreadcrumbs(segments, {
    project: async (slug) => {
      const p = await getProjectBySlug(actor, slug);
      return { id: p.id, name: p.name };
    },
    issue: async (projectId, issueId) => {
      const issue = await getIssueDetail(actor, projectId, issueId);
      return { number: issue.number, title: issue.title };
    },
    document: async (projectId, documentId) => (await getDocument(actor, projectId, documentId)).title,
    wikiPage: async (projectId, pageId) => (await getPage(actor, projectId, pageId)).title,
  });
  return <Breadcrumbs crumbs={crumbs} />;
}
