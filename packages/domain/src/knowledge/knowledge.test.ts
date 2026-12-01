import { describe, expect, it } from "vitest";
import { findingKnowledgeQuery } from "./knowledge";

describe("findingKnowledgeQuery", () => {
  const kindOf = (id: string) => ({ orders_db: "aws.rds_postgres", web_alb: "aws.alb" })[id];
  it("aims structural findings at the resource type and property, not the user's names", () => {
    const q = findingKnowledgeQuery(
      { message: 'RDS PostgreSQL "Orders DB": publicly_accessible is unknown', resourceIds: ["orders_db"] },
      { knowledgeQuery: "Unknown high-impact property", category: "provenance" },
      kindOf,
    );
    expect(q).toBe("aws_db_instance publicly_accessible");
  });
  it("keeps the rule query for security rules and adds the resource type", () => {
    const q = findingKnowledgeQuery(
      { message: 'Load balancer "Web ALB" listens on HTTP', resourceIds: ["web_alb"] },
      { knowledgeQuery: "application load balancer HTTPS listener certificate", category: "security" },
      kindOf,
    );
    expect(q).toBe("aws_lb application load balancer HTTPS listener certificate");
  });
  it("falls back to the rule query when nothing specific is known", () => {
    expect(
      findingKnowledgeQuery(
        { message: "x", resourceIds: [] },
        { knowledgeQuery: "VPC", category: "structure" },
        kindOf,
      ),
    ).toBe("VPC");
  });
});
