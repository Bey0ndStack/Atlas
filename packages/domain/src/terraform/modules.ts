import type { TemplateModule } from "./module";
import { networkModule } from "./network";

/**
 * The registered template modules, in generation order. Add a module here together with its tests. Output names must be
 * unique across modules because the root re-exports every output under its own name.
 */
export const TEMPLATE_MODULES: TemplateModule[] = [networkModule];
