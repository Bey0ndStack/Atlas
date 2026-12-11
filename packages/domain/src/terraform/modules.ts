import { computeModule } from "./compute";
import { dataModule } from "./data";
import { edgeModule } from "./edge";
import type { TemplateModule } from "./module";
import { networkModule } from "./network";

/**
 * The registered template modules, in generation order. Add a module here together with its tests. Output names must be
 * unique across modules because the root re-exports every output under its own name. Edge owns security_group_ids.
 */
export const TEMPLATE_MODULES: TemplateModule[] = [networkModule, edgeModule, computeModule, dataModule];
